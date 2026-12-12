/**
 * Invalidation runs after a write has already landed, so a failed dependency
 * read must be logged rather than turned into an error response: the write
 * stays, and whatever could not be reached falls back to expiring on its own
 * TTL instead of leaving the admin with a failed save.
 */
export async function revalidateSafely(label: string, invalidate: () => void | Promise<void>): Promise<void> {
  try {
    await invalidate();
  } catch (error) {
    console.error(`[cache] ${label} could not be invalidated:`, error instanceof Error ? error.message : error);
  }
}
