export class BacklogItemNotFoundError extends Error {
  constructor(id: number) {
    super(`Backlog item #${id} was not found.`);
    this.name = 'BacklogItemNotFoundError';
  }
}

export class RepositoryNotFoundError extends Error {
  constructor(selector: string) {
    super(`Repository "${selector}" was not found.`);
    this.name = 'RepositoryNotFoundError';
  }
}

export class AmbiguousRepositoryError extends Error {
  constructor(selector: string) {
    super(
      `Repository "${selector}" is ambiguous. Use its numeric repository ID.`,
    );
    this.name = 'AmbiguousRepositoryError';
  }
}

export class BlockingItemRemovalError extends Error {
  constructor(id: number) {
    super(
      `#${id} is a blocked-by condition of another item; mark it done instead of removing it.`,
    );
    this.name = 'BlockingItemRemovalError';
  }
}
