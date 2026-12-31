import { useQuery } from "@tanstack/react-query";
import { getApiClient } from "@/lib/api";
import { getSession } from "@/lib/api/sessions";
import { sessionKeys } from "./session";

export function useSession(id: string) {
  return useQuery({
    queryKey: sessionKeys.detail(id),
    queryFn: () => getSession(getApiClient(), id),
  });
}
