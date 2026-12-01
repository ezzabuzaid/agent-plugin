import { useQuery } from '@tanstack/react-query';

import { fetchBacklog } from './api.ts';

export function useBacklog() {
  return useQuery({
    queryKey: ['agent-backlog'],
    queryFn: fetchBacklog,
    refetchInterval: 5_000,
  });
}
