import { randomUUID } from 'crypto';

import * as schema from '../src/db/schema';
import { DashboardWidgetRepository } from '../src/modules/dashboard/dashboard-widget.repository';
import {
  closeAuthorizationMatrixE2EContext,
  createAuthorizationMatrixE2EContext,
  createLibraryWithFolder,
  createUserAndLogin,
  grantLibraryAccess,
  type AuthorizationMatrixE2EContext,
} from './e2e/authorization-matrix/authorization-matrix-harness';

const SCENARIO_TIMEOUT_MS = 60_000;
const SINCE = new Date('2026-12-03T00:00:00.000Z');

describe('Dashboard recent sessions (e2e)', { timeout: SCENARIO_TIMEOUT_MS }, () => {
  let ctx!: AuthorizationMatrixE2EContext;
  let repository!: DashboardWidgetRepository;
  let userId!: number;
  let otherUserId!: number;
  let libraryId!: number;
  let hiddenLibraryId!: number;
  let duneId!: number;
  let untitledId!: number;
  let hiddenBookId!: number;

  const seedBook = async (library: { libraryId: number; libraryFolderId: number }, title: string | null): Promise<number> => {
    const [book] = await ctx.db
      .insert(schema.books)
      .values({
        libraryId: library.libraryId,
        libraryFolderId: library.libraryFolderId,
        folderPath: `recent-sessions-${randomUUID()}`,
        status: 'present',
      })
      .returning({ id: schema.books.id });
    if (title !== null) await ctx.db.insert(schema.bookMetadata).values({ bookId: book!.id, title });
    return book!.id;
  };

  const seedSession = async (
    owner: number,
    bookId: number,
    startedAt: string,
    durationSeconds: number,
    source: schema.ReadingSession['source'] = 'koreader',
  ): Promise<void> => {
    const start = new Date(startedAt);
    await ctx.db.insert(schema.readingSessions).values({
      userId: owner,
      bookId,
      sessionId: randomUUID(),
      source,
      startedAt: start,
      endedAt: new Date(start.getTime() + durationSeconds * 1000),
      durationSeconds,
    });
  };

  beforeAll(async () => {
    ctx = await createAuthorizationMatrixE2EContext();
    repository = ctx.app.get(DashboardWidgetRepository);

    const library = await createLibraryWithFolder(ctx, { name: `recent-sessions-${randomUUID()}` });
    const hidden = await createLibraryWithFolder(ctx, { name: `recent-sessions-hidden-${randomUUID()}` });
    libraryId = library.libraryId;
    hiddenLibraryId = hidden.libraryId;
    userId = (await createUserAndLogin(ctx)).userId;
    otherUserId = (await createUserAndLogin(ctx)).userId;
    await grantLibraryAccess(ctx, userId, libraryId);
    await grantLibraryAccess(ctx, otherUserId, libraryId);

    duneId = await seedBook(library, 'Dune');
    untitledId = await seedBook(library, null);
    hiddenBookId = await seedBook(hidden, 'Hidden');

    await seedSession(userId, duneId, '2026-12-16T21:40:00.000Z', 2880, 'web');
    await seedSession(userId, duneId, '2026-12-17T07:10:00.000Z', 1510);
    await seedSession(userId, untitledId, '2026-12-10T18:00:00.000Z', 29, 'kobo');
    await seedSession(userId, untitledId, '2026-12-09T18:00:00.000Z', 600, null);
    await seedSession(userId, duneId, '2026-12-08T18:00:00.000Z', 0);
    await seedSession(userId, duneId, '2026-12-02T23:59:00.000Z', 900);
    await seedSession(userId, hiddenBookId, '2026-12-17T08:00:00.000Z', 900);
    await seedSession(otherUserId, duneId, '2026-12-17T09:00:00.000Z', 900);
  });

  afterAll(async () => {
    await closeAuthorizationMatrixE2EContext(ctx);
  });

  it('returns only sessions of this reader in the window, newest first, with the book title', async () => {
    const rows = await repository.getRecentSessions(userId, [libraryId], SINCE, 10);

    expect(rows.map((row) => [row.bookId, row.bookTitle, row.source, row.startedAt.toISOString(), row.durationSeconds])).toEqual([
      [duneId, 'Dune', 'koreader', '2026-12-17T07:10:00.000Z', 1510],
      [duneId, 'Dune', 'web', '2026-12-16T21:40:00.000Z', 2880],
      [untitledId, null, 'kobo', '2026-12-10T18:00:00.000Z', 29],
      [untitledId, null, null, '2026-12-09T18:00:00.000Z', 600],
    ]);
  });

  it('stops at the limit and keeps the newest', async () => {
    const rows = await repository.getRecentSessions(userId, [libraryId], SINCE, 2);

    expect(rows.map((row) => row.startedAt.toISOString())).toEqual(['2026-12-17T07:10:00.000Z', '2026-12-16T21:40:00.000Z']);
  });

  it('includes a library only when it is among the accessible ones', async () => {
    const rows = await repository.getRecentSessions(userId, [libraryId, hiddenLibraryId], SINCE, 1);

    expect(rows.map((row) => row.bookId)).toEqual([hiddenBookId]);
  });

  it('returns nothing without accessible libraries', async () => {
    await expect(repository.getRecentSessions(userId, [], SINCE, 8)).resolves.toEqual([]);
  });
});
