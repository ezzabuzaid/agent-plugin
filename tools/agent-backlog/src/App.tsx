import {
  Badge,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
  ScrollArea,
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
  ToggleGroup,
  ToggleGroupItem,
} from '@zukhruf/shadcn';
import { cn } from 'cn';
import {
  Bug,
  Check,
  Database,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { useBacklog } from './app/use-backlog.ts';
import {
  type BacklogKind,
  type BacklogStatus,
  type RepositorySummary,
  type WorkType,
  isBacklogKind,
  isWorkType,
} from './domain/backlog-item.ts';
import type { ItemWithReadiness } from './domain/condition.ts';

type KindFilter = BacklogKind | 'all';
type WorkTypeFilter = WorkType | 'all';
type StatusFilter = BacklogStatus | 'all';
type RepositoryFilter = number | 'all';

interface BacklogView {
  kind: KindFilter;
  repository: RepositoryFilter;
  search: string;
  selectedId: number | null;
  setKind: (kind: KindFilter) => void;
  setRepository: (repository: RepositoryFilter) => void;
  setSearch: (search: string) => void;
  setSelectedId: (id: number | null) => void;
  setStatus: (status: StatusFilter) => void;
  setWorkType: (workType: WorkTypeFilter) => void;
  status: StatusFilter;
  workType: WorkTypeFilter;
}

const BacklogViewContext = createContext<BacklogView | null>(null);

const kindMetadata: Record<
  BacklogKind,
  { icon: typeof Bug; label: string; className: string }
> = {
  feature: {
    icon: Sparkles,
    label: 'Feature',
    className: 'bg-primary/10 text-primary',
  },
  defect: {
    icon: Bug,
    label: 'Defect',
    className: 'bg-destructive/8 text-destructive',
  },
  risk: {
    icon: ShieldCheck,
    label: 'Risk',
    className: 'bg-primary/10 text-primary',
  },
  debt: {
    icon: Wrench,
    label: 'Debt',
    className: 'bg-foreground/6 text-foreground/70',
  },
};

const workTypeMetadata: Record<WorkType, { label: string }> = {
  business: { label: 'Business' },
  internal: { label: 'Internal' },
  change: { label: 'Change' },
  unplanned: { label: 'Unplanned' },
};

export function App() {
  const [kind, setKind] = useState<KindFilter>('all');
  const [workType, setWorkType] = useState<WorkTypeFilter>('all');
  const [repository, setRepository] = useState<RepositoryFilter>('all');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<StatusFilter>('open');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const view = useMemo(
    () => ({
      kind,
      repository,
      search,
      selectedId,
      setKind,
      setRepository,
      setSearch,
      setSelectedId,
      setStatus,
      setWorkType,
      status,
      workType,
    }),
    [kind, repository, search, selectedId, status, workType],
  );

  return (
    <BacklogViewContext.Provider value={view}>
      <main className="min-h-dvh px-3 py-3 sm:px-5 sm:py-5 lg:px-8 lg:py-7">
        <section className="backlog-shell mx-auto flex min-h-[calc(100dvh-1.5rem)] max-w-6xl flex-col overflow-hidden rounded-2xl sm:min-h-[calc(100dvh-2.5rem)] lg:min-h-[calc(100dvh-3.5rem)]">
          <BacklogWorkspace />
        </section>
      </main>
    </BacklogViewContext.Provider>
  );
}

function BacklogWorkspace() {
  const backlog = useBacklog();
  const view = useBacklogView();
  const items = backlog.data?.items ?? [];
  const repositories = backlog.data?.repositories ?? [];
  const filteredItems = filterItems(items, view);
  const selectedId = filteredItems.some((item) => item.id === view.selectedId)
    ? view.selectedId
    : (filteredItems[0]?.id ?? null);
  const openCount = items.filter((item) => item.status === 'open').length;

  return (
    <>
      <WorkspaceHeader
        openCount={openCount}
        repositoryCount={repositories.length}
        refreshing={backlog.isFetching}
      />
      <Filters items={items} repositories={repositories} />
      <div className="min-h-0 flex-1 px-3 pb-3 sm:px-6 sm:pb-5">
        <ScrollArea className="h-[calc(100dvh-17.5rem)] min-h-80 sm:h-[calc(100dvh-16rem)] lg:h-[calc(100dvh-15rem)]">
          <div className="space-y-1.5 pr-3">
            {backlog.isPending ? <LoadingRows /> : null}
            {backlog.isError ? (
              <InlineMessage
                title="Could not load the backlog"
                detail={backlog.error.message}
                tone="error"
              />
            ) : null}
            {!backlog.isPending &&
            !backlog.isError &&
            filteredItems.length === 0 ? (
              <InlineMessage
                title="No matching items"
                detail="Adjust the filters or use agent-backlog add from the terminal."
              />
            ) : null}
            {filteredItems.map((item) => (
              <BacklogRow
                key={item.id}
                item={item}
                selected={item.id === selectedId}
              />
            ))}
          </div>
        </ScrollArea>
      </div>
      <DatabasePath path={backlog.data?.databasePath} />
    </>
  );
}

function WorkspaceHeader({
  openCount,
  refreshing,
  repositoryCount,
}: {
  openCount: number;
  refreshing: boolean;
  repositoryCount: number;
}) {
  return (
    <header className="flex items-start justify-between gap-4 px-4 pt-5 pb-4 sm:px-7 sm:pt-7">
      <div>
        <div className="flex items-center gap-2.5">
          <span className="bg-primary text-primary-foreground flex size-7 items-center justify-center rounded-lg text-xs font-semibold">
            A
          </span>
          <h1 className="text-lg font-semibold text-balance">Agent Backlog</h1>
        </div>
        <p className="text-muted-foreground mt-2 text-sm text-pretty">
          Work captured across {repositoryCount}{' '}
          {repositoryCount === 1 ? 'repository' : 'repositories'}.
        </p>
      </div>
      <div className="flex items-center gap-2 pt-1">
        <RefreshCw
          className={cn(
            'text-muted-foreground size-3.5',
            refreshing && 'opacity-50',
          )}
          aria-label={refreshing ? 'Refreshing backlog' : 'Backlog is current'}
        />
        <span className="font-mono text-xs tabular-nums">{openCount} open</span>
      </div>
    </header>
  );
}

function Filters({
  items,
  repositories,
}: {
  items: ItemWithReadiness[];
  repositories: RepositorySummary[];
}) {
  const view = useBacklogView();
  const searchInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function handleKeyboardShortcut(event: KeyboardEvent) {
      const target = event.target;
      const isEditing =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        (target instanceof HTMLElement && target.isContentEditable);

      if (event.key === '/' && !isEditing) {
        event.preventDefault();
        searchInput.current?.focus();
      }

      if (
        event.key === 'Escape' &&
        document.activeElement === searchInput.current
      ) {
        view.setSearch('');
        searchInput.current?.blur();
      }
    }

    document.addEventListener('keydown', handleKeyboardShortcut);
    return () =>
      document.removeEventListener('keydown', handleKeyboardShortcut);
  }, [view]);

  return (
    <div className="px-3 pb-4 sm:px-6">
      <div className="filter-surface grid gap-3 rounded-xl p-2.5 lg:grid-cols-[minmax(12rem,0.8fr)_minmax(16rem,1.4fr)_auto] lg:items-center">
        <RepositorySelect items={items} repositories={repositories} />
        <InputGroup className="bg-background/70 h-9 rounded-lg border-0 shadow-none">
          <InputGroupAddon>
            <Search aria-hidden="true" />
          </InputGroupAddon>
          <InputGroupInput
            ref={searchInput}
            aria-label="Search backlog"
            placeholder="Search title, description, source"
            value={view.search}
            onChange={(event) => view.setSearch(event.target.value)}
          />
          <InputGroupAddon align="inline-end">
            <InputGroupText className="font-mono">/</InputGroupText>
          </InputGroupAddon>
        </InputGroup>
        <div className="flex min-w-0 flex-wrap items-center gap-2 sm:flex-nowrap">
          <StatusToggle />
          <KindSelect />
          <WorkTypeSelect />
        </div>
      </div>
    </div>
  );
}

function RepositorySelect({
  items,
  repositories,
}: {
  items: ItemWithReadiness[];
  repositories: RepositorySummary[];
}) {
  const view = useBacklogView();

  return (
    <Select
      items={[
        { value: 'all', label: `All repositories (${items.length})` },
        ...repositories.map((repository) => ({
          value: String(repository.id),
          label: `${repository.name}(${repository.openCount}open)`,
        })),
      ]}
      value={String(view.repository)}
      onValueChange={(value) => {
        if (value === null) return;
        view.setRepository(toRepositoryFilter(value));
      }}
    >
      <SelectTrigger
        aria-label="Filter by repository"
        className="bg-background/70 h-9 w-full rounded-lg border-0 shadow-none"
      >
        <SelectValue placeholder="All repositories" />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          <SelectItem value="all">All repositories ({items.length})</SelectItem>
          {repositories.map((repository) => (
            <SelectItem key={repository.id} value={String(repository.id)}>
              {repository.name} ({repository.openCount} open)
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

function StatusToggle() {
  const view = useBacklogView();

  return (
    <ToggleGroup
      value={[view.status]}
      variant="default"
      size="sm"
      aria-label="Filter by status"
      className="bg-background/70 rounded-lg p-0.5"
      onValueChange={(value) => {
        // Base UI hands back the pressed values; a re-click empties it.
        if (value[0]) view.setStatus(toStatusFilter(value[0]));
      }}
    >
      <ToggleGroupItem value="open" aria-label="Show open items">
        Open
      </ToggleGroupItem>
      <ToggleGroupItem value="done" aria-label="Show completed items">
        Done
      </ToggleGroupItem>
      <ToggleGroupItem value="all" aria-label="Show all items">
        All
      </ToggleGroupItem>
    </ToggleGroup>
  );
}

function KindSelect() {
  const view = useBacklogView();

  return (
    <Select
      items={[
        { value: 'all', label: 'All kinds' },
        ...Object.entries(kindMetadata).map(([kind, metadata]) => ({
          value: kind,
          label: metadata.label,
        })),
      ]}
      value={view.kind}
      onValueChange={(value) => {
        if (value === null) return;
        view.setKind(toKindFilter(value));
      }}
    >
      <SelectTrigger
        aria-label="Filter by kind"
        className="bg-background/70 h-9 w-full min-w-32 flex-1 rounded-lg border-0 shadow-none sm:w-36"
      >
        <SelectValue placeholder="All kinds" />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          <SelectItem value="all">All kinds</SelectItem>
          {Object.entries(kindMetadata).map(([kind, metadata]) => (
            <SelectItem key={kind} value={kind}>
              {metadata.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

function WorkTypeSelect() {
  const view = useBacklogView();

  return (
    <Select
      items={[
        { value: 'all', label: 'All work types' },
        ...Object.entries(workTypeMetadata).map(([workType, metadata]) => ({
          value: workType,
          label: metadata.label,
        })),
      ]}
      value={view.workType}
      onValueChange={(value) => {
        if (value === null) return;
        view.setWorkType(toWorkTypeFilter(value));
      }}
    >
      <SelectTrigger
        aria-label="Filter by work type"
        className="bg-background/70 h-9 w-full min-w-32 flex-1 rounded-lg border-0 shadow-none sm:w-36"
      >
        <SelectValue placeholder="All work types" />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          <SelectItem value="all">All work types</SelectItem>
          {Object.entries(workTypeMetadata).map(([workType, metadata]) => (
            <SelectItem key={workType} value={workType}>
              {metadata.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

function BacklogRow({
  item,
  selected,
}: {
  item: ItemWithReadiness;
  selected: boolean;
}) {
  const view = useBacklogView();
  const metadata = kindMetadata[item.kind];
  const Icon = metadata.icon;

  return (
    <Collapsible open={selected}>
      <article
        className={cn(
          'backlog-row rounded-xl px-3.5 py-3 sm:px-4',
          selected && 'backlog-row-selected',
        )}
      >
        <CollapsibleTrigger
          className="focus-visible:ring-ring w-full rounded-lg text-left outline-none focus-visible:ring-2"
          onClick={() => view.setSelectedId(item.id)}
        >
          <span className="flex items-start gap-3">
            <span
              className={cn(
                'mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg',
                metadata.className,
              )}
            >
              <Icon className="size-3.5" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-start justify-between gap-4">
                <span
                  className={cn(
                    'line-clamp-2 text-sm font-medium text-pretty',
                    item.status === 'done' &&
                      'text-muted-foreground line-through',
                  )}
                >
                  {item.title}
                </span>
                <span className="text-muted-foreground shrink-0 font-mono text-[11px] tabular-nums">
                  #{item.id}
                </span>
              </span>
              <span className="text-muted-foreground mt-1.5 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 text-xs">
                <span className="truncate">{item.repositoryName}</span>
                <span className="flex items-center gap-3">
                  {item.readiness === 'waiting' ||
                  item.readiness === 'unknown' ? (
                    <Badge variant="outline">{item.readiness}</Badge>
                  ) : null}
                  <span>{metadata.label}</span>
                  <span>{workTypeMetadata[item.workType].label}</span>
                  <span className="font-mono tabular-nums">
                    {formatDate(item.updatedAtMs)}
                  </span>
                </span>
              </span>
            </span>
          </span>
        </CollapsibleTrigger>

        <CollapsibleContent>
          <SelectedItem item={item} />
        </CollapsibleContent>
      </article>
    </Collapsible>
  );
}

function SelectedItem({ item }: { item: ItemWithReadiness }) {
  return (
    <div className="mt-4 ml-10 pb-1 sm:ml-10">
      {item.description ? (
        <p className="text-muted-foreground max-w-3xl text-sm leading-6 text-pretty">
          {item.description}
        </p>
      ) : null}
      <dl className="mt-4 grid gap-x-8 gap-y-2 text-xs sm:grid-cols-2 lg:grid-cols-4">
        <DetailRow label="Repository" value={item.repositoryName} />
        <DetailRow
          label="Work type"
          value={workTypeMetadata[item.workType].label}
        />
        {item.source ? <DetailRow label="Source" value={item.source} /> : null}
        <DetailRow label="Created" value={formatTimestamp(item.createdAtMs)} />
        <DetailRow label="Updated" value={formatTimestamp(item.updatedAtMs)} />
      </dl>
      {item.status === 'done' ? (
        <Badge className="bg-primary/10 text-primary mt-4 border-0 shadow-none">
          <Check aria-hidden="true" />
          Completed
        </Badge>
      ) : null}
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="truncate font-mono tabular-nums" title={value}>
        {value}
      </dd>
    </div>
  );
}

function DatabasePath({ path }: { path?: string }) {
  if (!path) return null;

  return (
    <footer className="text-muted-foreground flex items-center gap-2 px-6 pb-4 font-mono text-[11px] sm:px-7">
      <Database className="size-3 shrink-0" aria-hidden="true" />
      <span className="truncate" title={path}>
        {path}
      </span>
    </footer>
  );
}

function InlineMessage({
  detail,
  title,
  tone = 'default',
}: {
  detail: string;
  title: string;
  tone?: 'default' | 'error';
}) {
  return (
    <div className="bg-muted/50 rounded-xl px-6 py-12 text-center">
      <h2
        className={cn(
          'text-sm font-medium',
          tone === 'error' && 'text-destructive',
        )}
      >
        {title}
      </h2>
      <p className="text-muted-foreground mt-1 text-xs text-pretty">{detail}</p>
    </div>
  );
}

function LoadingRows() {
  return (
    <div aria-label="Loading backlog" className="space-y-1.5">
      {Array.from({ length: 5 }, (_, index) => (
        <div
          key={index}
          className="bg-muted/55 flex gap-3 rounded-xl px-4 py-3"
        >
          <div className="bg-muted size-7 rounded-lg" />
          <div className="flex-1 space-y-2">
            <div className="bg-muted h-4 w-2/3 rounded" />
            <div className="bg-muted h-3 w-1/3 rounded" />
          </div>
        </div>
      ))}
    </div>
  );
}

function filterItems(
  items: ItemWithReadiness[],
  view: BacklogView,
): ItemWithReadiness[] {
  const search = view.search.trim().toLocaleLowerCase();

  return items.filter((item) => {
    const matchesSearch =
      search.length === 0 ||
      [item.title, item.description, item.repositoryName, item.source]
        .filter((value) => Boolean(value))
        .some((value) => value?.toLocaleLowerCase().includes(search));

    return (
      matchesSearch &&
      (view.repository === 'all' || item.repositoryId === view.repository) &&
      (view.kind === 'all' || item.kind === view.kind) &&
      (view.workType === 'all' || item.workType === view.workType) &&
      (view.status === 'all' || item.status === view.status)
    );
  });
}

function useBacklogView(): BacklogView {
  const view = useContext(BacklogViewContext);
  if (!view) throw new Error('Backlog view context is missing.');
  return view;
}

function toKindFilter(value: string): KindFilter {
  return isBacklogKind(value) ? value : 'all';
}

function toWorkTypeFilter(value: string): WorkTypeFilter {
  return isWorkType(value) ? value : 'all';
}

function toStatusFilter(value: string): StatusFilter {
  if (value === 'open' || value === 'done') return value;
  return 'all';
}

function toRepositoryFilter(value: string): RepositoryFilter {
  if (value === 'all') return value;
  const repositoryId = Number(value);
  return Number.isInteger(repositoryId) ? repositoryId : 'all';
}

function formatDate(value: number): string {
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
  }).format(new Date(value));
}

function formatTimestamp(value: number): string {
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(value));
}
