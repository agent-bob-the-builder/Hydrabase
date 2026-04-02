import type { FerrisFact } from '../../types/hydrabase-schemas'
import type { Repositories } from '../db'

import { warn } from '../../utils/log'
import { Trace } from '../../utils/trace'
import { FerrisFactsRepository } from '../db/repositories/FerrisFactsRepository'

/**
 * FerrisFactsManager — parallel to MetadataManager, but for Ferris agent memory facts.
 *
 * Handles:
 * - Storing local Ferris facts (upsertFromPlugin)
 * - Voting on peer-submitted facts (upsertFromPeer)
 * - Confidence propagation: trust-weighted aggregation across peers
 * - Search by content text
 * - Lookup by soul_id
 *
 * Confidence model:
 *   finalConfidence = (peerConfidence * 0.6) + (localPriorConfidence * 0.3) + (voteCount * 0.1)
 *
 * Peer confidence for Ferris peers is computed the same way Hydrabase computes it:
 *   match/mismatch ratio against other peers' facts on the same soul_id.
 */
export default class FerrisFactsManager {
  public readonly id = 'FerrisFacts'

  // getPeerConfidence is mutable so it can be updated after construction
  // (actual peer confidence comes from PeerManager which is created after FerrisFactsManager)
  private _getPeerConfidence: (address: `0x${string}`) => number

  constructor(
    private readonly db: FerrisFactsRepository,
    private readonly soulIdCutoff: number,
    getPeerConfidence: (address: `0x${string}`) => number,
  ) {
    this._getPeerConfidence = getPeerConfidence
  }

  /** Update peer confidence function after PeerManager is available */
  setPeerConfidence(getPeerConfidence: (address: `0x${string}`) => number) {
    this._getPeerConfidence = getPeerConfidence
  }

  // -------------------------------------------------------------------------
  // Public API (called by Node.ts HIP2 handler)
  // -------------------------------------------------------------------------

  /**
   * Handle a ferris.facts search — full-text search by content.
   */
  async searchFacts(query: string): Promise<FerrisFact[]> {
    const trace = Trace.start(`[FERRIS] Searching facts: ${query}`)
    const cached = this.db.searchByContent(query)
    trace.step(`[FERRIS] Found ${cached.length} cached facts`)
    trace.success()
    return cached
  }

  /**
   * Handle a ferris.lookup — lookup by soul_id.
   */
  async lookupBySoulId(soulId: string): Promise<FerrisFact[]> {
    return this.db.lookupBySoulId(soulId)
  }

  /**
   * Handle ferris.submit — store a new Ferris fact from local Ferris instance.
   * Called when Ferris agent's memory commits a new fact.
   */
  async submitFact(fact: Omit<FerrisFact, 'address' | 'vote_count'>, ulid: string): Promise<FerrisFact> {
    const id = fact.id || `fact_${ulid}`
    const soul_id = fact.soul_id || this._computeSoulId('ferris', id)
    const now = Date.now()

    const stored: FerrisFact = {
      ...fact,
      id,
      soul_id,
      plugin_id: 'ferris',
      address: '0x0',
      timestamp: fact.timestamp || now,
      expires_at: fact.ttl ? now + fact.ttl : null,
      vote_count: 0,
      content_raw: JSON.stringify(fact.content),
    }

    this.db.upsertFromPlugin(stored as any)
    return stored
  }

  /**
   * Handle ferris.vote — record a peer's vote/confidence on a fact.
   * Updates the fact's confidence using trust-weighted formula.
   */
  async voteFact(
    soulId: string,
    peerAddress: `0x${string}`,
    peerConfidence: number,
    factConfidence: number,
  ): Promise<FerrisFact | null> {
    const existing = this.db.lookupBySoulId(soulId)
    const matching = existing.find(f => f.address === peerAddress)
    if (!matching) return null

    const peerWeight = this._getPeerConfidence(peerAddress)
    // Trust-weighted confidence update
    const updatedConfidence = (peerConfidence * 0.6) + (factConfidence * 0.3) + (peerWeight * 0.1)

    const updated: FerrisFact = {
      ...matching,
      confidence: Math.max(-1, Math.min(1, updatedConfidence)),
      vote_count: matching.vote_count + 1,
    }

    this.db.upsertFromPeer(updated as any, peerAddress)
    return updated
  }

  // -------------------------------------------------------------------------
  // Node-side: receive a fact from a peer and store it
  // -------------------------------------------------------------------------

  /**
   * Called when a peer sends a Ferris fact (via HIP2 relay).
   * Stores the fact locally and computes its confidence.
   */
  async receiveFactFromPeer(fact: FerrisFact, peerAddress: `0x${string}`): Promise<FerrisFact> {
    const peerWeight = this._getPeerConfidence(peerAddress)
    const priorConfidence = fact.confidence ?? 0.5

    // Compute trust-weighted confidence
    const finalConfidence = (peerWeight * 0.6) + (priorConfidence * 0.3) + (peerWeight * 0.1)

    const stored: FerrisFact = {
      ...fact,
      address: peerAddress,
      confidence: Math.max(-1, Math.min(1, finalConfidence)),
      vote_count: 1,
      content_raw: typeof fact.content === 'string' ? fact.content : JSON.stringify(fact.content),
    }

    this.db.upsertFromPeer(stored as any, peerAddress)
    return stored
  }

  // -------------------------------------------------------------------------
  // Query helpers
  // -------------------------------------------------------------------------

  /** Get all active (non-expired) facts */
  getActiveFacts(): FerrisFact[] {
    return this.db.getActiveFacts()
  }

  /** Get facts by type */
  getFactsByType(type: FerrisFact['type']): FerrisFact[] {
    return this.db.lookupByType(type)
  }

  // -------------------------------------------------------------------------
  // Internal
  // -------------------------------------------------------------------------

  private _computeSoulId(pluginId: string, id: string): string {
    return `soul_${Bun.hash(`${pluginId}:${id}`.slice(0, this.soulIdCutoff))}`
  }
}
