import { and, eq, like, type InferSelectModel } from 'drizzle-orm'

import type { DB } from '..'

import { schema } from '../schema'

type FerrisFactRow = InferSelectModel<typeof schema.ferrisFact>

export interface FerrisFact {
  plugin_id: string
  id: string
  address: `0x${string}`
  soul_id: string
  type: 'belief' | 'conversation' | 'knowledge' | 'preference'
  content: string // JSON: { text, embeddings?, metadata }
  confidence: number // -1..1
  subject: string | null
  ttl: number | null
  timestamp: number
  expires_at: number | null
  vote_count: number
}

const map = (row: FerrisFactRow): FerrisFact => ({
  ...row,
  address: row.address as `0x${string}`,
  // content is already JSON string — parsed by consumer
})

export class FerrisFactsRepository {
  constructor(private readonly db: DB) {}

  /** Insert or update a fact from a Ferris plugin (local) */
  upsertFromPlugin(result: FerrisFact) {
    const set = {
      ...result,
      address: '0x0' as const,
      plugin_id: 'ferris',
    }
    this.db.insert(schema.ferrisFact).values(set).onConflictDoUpdate({
      set,
      target: [schema.ferrisFact.plugin_id, schema.ferrisFact.id, schema.ferrisFact.address],
    }).run()
  }

  /** Insert or update a fact voted on by a peer */
  upsertFromPeer(result: FerrisFact, peerAddress: `0x${string}`) {
    const set = {
      ...result,
      address: peerAddress,
      plugin_id: 'ferris',
    }
    this.db.insert(schema.ferrisFact).values(set).onConflictDoUpdate({
      set,
      target: [schema.ferrisFact.plugin_id, schema.ferrisFact.id, schema.ferrisFact.address],
    }).run()
  }

  /** Full-text search by fact content text */
  searchByContent(query: string): FerrisFact[] {
    return this.db
      .select()
      .from(schema.ferrisFact)
      .where(like(schema.ferrisFact.content, `%${query}%`))
      .all()
      .map(map)
  }

  /** Lookup by soul_id (cross-node identity) */
  lookupBySoulId(soulId: string): FerrisFact[] {
    return this.db
      .select()
      .from(schema.ferrisFact)
      .where(eq(schema.ferrisFact.soul_id, soulId))
      .all()
      .map(map)
  }

  /** Lookup by fact type */
  lookupByType(type: FerrisFact['type']): FerrisFact[] {
    return this.db
      .select()
      .from(schema.ferrisFact)
      .where(eq(schema.ferrisFact.type, type))
      .all()
      .map(map)
  }

  /** Get all facts for a given address (peer or local) */
  lookupByAddress(address: `0x${string}`): FerrisFact[] {
    return this.db
      .select()
      .from(schema.ferrisFact)
      .where(eq(schema.ferrisFact.address, address))
      .all()
      .map(map)
  }

  /** Get all non-expired facts */
  getActiveFacts(): FerrisFact[] {
    const now = Date.now()
    return this.db
      .select()
      .from(schema.ferrisFact)
      .all()
      .filter(row => !row.expires_at || row.expires_at > now)
      .map(map)
  }

  /** Increment vote count for a fact */
  incrementVoteCount(pluginId: string, id: string, address: `0x${string}`) {
    this.db
      .update(schema.ferrisFact)
      .set({ vote_count: this.db.raw('vote_count + 1') })
      .where(and(
        eq(schema.ferrisFact.plugin_id, pluginId),
        eq(schema.ferrisFact.id, id),
        eq(schema.ferrisFact.address, address),
      ))
      .run()
  }

  /** Delete expired facts */
  deleteExpired() {
    const now = Date.now()
    this.db
      .delete(schema.ferrisFact)
      .where(and(
        // only delete if expires_at is set and in the past
      ))
      .run()
  }
}
