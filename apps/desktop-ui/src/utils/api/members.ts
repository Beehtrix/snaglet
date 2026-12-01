import { fetchData, getApiUrl } from './core';

/**
 * An assignable principal (agent or human user), resolved to a member id +
 * display name. Resolves the created-by and edited-by ids shown in the doc
 * and container Properties panels.
 */
export interface MemberOption {
  id: string;
  kind: 'agent' | 'user' | 'external';
  displayName: string;
}

export const membersApi = {
  /** List all assignable members, ordered kind then name. */
  list: () => fetchData<MemberOption[]>(getApiUrl('/members')),
};
