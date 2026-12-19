import { useSyncExternalStore } from "react";

export type Route = { page: "home" } | { page: "join"; code: string } | { page: "group"; id: string };

// Pages live after the # in the address, e.g. /#/join/abc. The web server never
// sees that part, so links work on any static host and invite codes stay out of its logs.
export const homeLink = "#/";
export const groupLink = (id: string) => `#/group/${id}`;
export const inviteUrl = (code: string) =>
  `${window.location.origin}${window.location.pathname}#/join/${code}`;

function subscribe(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  const [, page, value] = hash.split("/");
  if (page === "join" && value) return { page, code: value };
  if (page === "group" && value) return { page, id: value };
  return { page: "home" };
}
