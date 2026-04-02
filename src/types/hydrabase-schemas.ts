import z from 'zod'

// Ferris Facts schemas
export const FerrisFactContentSchema = z.object({
  text: z.string(),                    // the actual memory/belief text
  embeddings: z.array(z.number()).optional(), // vector representation
  metadata: z.record(z.string(), z.unknown()).optional(), // source, context, tags
})

export const FerrisFactSearchResultSchema = z.object({
  plugin_id: z.literal('ferris'),
  id: z.string(),                      // e.g. "fact_${ulid()}"
  address: z.string().startsWith('0x').transform(v => v as `0x${string}`),
  soul_id: z.string(),                  // cross-node identity
  type: z.enum(['belief', 'conversation', 'knowledge', 'preference']),
  content: FerrisFactContentSchema,     // parsed JSON content
  content_raw: z.string(),              // raw JSON string (for storage/transport)
  confidence: z.number().min(-1).max(1),
  subject: z.string().nullable(),
  ttl: z.number().int().nonnegative().nullable(),
  timestamp: z.number().int().nonnegative(),
  expires_at: z.number().int().nonnegative().nullable(),
  vote_count: z.number().int().nonnegative().default(0),
})

export type FerrisFact = z.infer<typeof FerrisFactSearchResultSchema>

export const TrackSearchResultSchema = z.object({
  address: z.string().startsWith('0x').transform(v => v as `0x${string}`),
  album: z.string(),
  artists: z.array(z.string()),
  confidence: z.number().min(-1).max(1),
  duration_ms: z.number(),
  external_urls: z.record(z.string(), z.url()),
  id: z.string(),
  image_url: z.url(),
  name: z.string(),
  plugin_id: z.string(),
  popularity: z.number(),
  preview_url: z.string(),
  soul_id: z.string()
})

export const ArtistSearchResultSchema = z.object({
  address: z.string().startsWith('0x').transform(v => v as `0x${string}`),
  confidence: z.number().min(-1).max(1),
  external_urls: z.object({
    itunes: z.url(),
    spotify: z.url()
  }).partial(),
  followers: z.number(),
  genres: z.array(z.string()),
  id: z.string(),
  image_url: z.string(),
  name: z.string(),
  plugin_id: z.string(),
  popularity: z.number(),
  soul_id: z.string()
})

export const AlbumSearchResultSchema = z.object({
  address: z.string().startsWith('0x').transform(v => v as `0x${string}`),
  album_type: z.string(),
  artists: z.array(z.string()),
  confidence: z.number().min(-1).max(1),
  external_urls: z.object({
    itunes: z.url(),
    spotify: z.url()
  }).partial(),
  id: z.string(),
  image_url: z.url(),
  name: z.string(),
  plugin_id: z.string(),
  release_date: z.string(),
  soul_id: z.string(),
  total_tracks: z.number()
})

export interface MetadataPlugin {
  albumTracks: (id: string) => Promise<Omit<Track, 'address' | 'soul_id'>[]>
  artistAlbums: (id: string) => Promise<Omit<Album, 'address' | 'soul_id'>[]>
  artistTracks: (id: string) => Promise<Omit<Track, 'address' | 'soul_id'>[]>
  id: string
  searchAlbums: (query: string) => Promise<Omit<Album, 'address' | 'soul_id'>[]>
  searchArtists: (query: string) => Promise<Omit<Artist, 'address' | 'soul_id'>[]>
  searchTracks: (query: string) => Promise<Omit<Track, 'address' | 'soul_id'>[]>
}


export const RequestSchema = z.object({
  query: z.string(),
  type: z.union([
    z.literal('tracks'),
    z.literal('artists'),
    z.literal('albums'),
    z.literal('artist.albums'),
    z.literal('artist.tracks'),
    z.literal('album.tracks'),
    // Ferris Facts types
    z.literal('ferris.facts'),     // search facts by content
    z.literal('ferris.lookup'),    // lookup fact by soul_id
    z.literal('ferris.submit'),    // submit a new fact
    z.literal('ferris.vote'),      // vote on an existing fact
  ])
})
export const ResponseSchema = z.union([z.array(TrackSearchResultSchema), z.array(ArtistSearchResultSchema), z.array(AlbumSearchResultSchema), z.array(FerrisFactSearchResultSchema)])

export const MessageEnvelopeSchema = z.object({
  from: z.string().startsWith('0x').transform(v => v as `0x${string}`),
  payload: z.string(),
  sig: z.string(),
  timestamp: z.number().int().nonnegative(),
  to: z.string().startsWith('0x').transform(v => v as `0x${string}`),
  ttl: z.number().int().positive()
})

export type Album = z.infer<typeof AlbumSearchResultSchema>
export type Artist = z.infer<typeof ArtistSearchResultSchema>
export type MessageEnvelope = z.infer<typeof MessageEnvelopeSchema>
export interface PendingRequest<T extends Request['type']> {
  resolve: (value: false | Response<T>) => void
  startedAt: number
  timeout: ReturnType<typeof setTimeout>
}

export type Props = SearchResultsProps & {
  onClearHistory: () => void
  onHistorySelect: (entry: SearchHistoryEntry) => void
  onRemoveHistory: (entry: SearchHistoryEntry, e: React.MouseEvent) => void
  onSearch: () => void
  searchError: null | string
  searchHistory: SearchHistoryEntry[]
  searchQuery: string
  setSearchQuery: (q: string) => void
  setSearchResults: (searchResults: null | unknown[]) => void
  setSearchType: (t: Request['type']) => void
  setShowHistory: (show: boolean) => void
  showHistory: boolean
}
export type Request = z.infer<typeof RequestSchema>
export type Response<T extends keyof SearchResult = keyof SearchResult> = SearchResult[T][]

export interface SearchHistoryEntry {
  id: number
  query: string
  resultCount: number
  timestamp: number
  type: Request['type']
}

export interface SearchResult {
  'album.tracks': Track
  albums: Album
  'artist.albums': Album
  'artist.tracks': Track
  artists: Artist
  tracks: Track
  // Ferris Facts
  'ferris.facts': FerrisFact
  'ferris.lookup': FerrisFact
  'ferris.submit': FerrisFact
  'ferris.vote': FerrisFact
}

export interface SearchResultsProps {
  onTogglePlay: (id: string, previewUrl: string) => void
  playingId: null | string
  searchElapsed: null | number
  searchLoading: boolean
  searchResults: null | unknown[]
  searchType: Request['type']
}
export type Track = z.infer<typeof TrackSearchResultSchema>
