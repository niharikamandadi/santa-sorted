import { generateClient } from "aws-amplify/data";
import type { Schema } from "../amplify/data/resource";
import type { Group } from "../amplify/functions/api/groups";

export type { Group };

// Created on first use, because Amplify must be configured before this runs.
let cached: ReturnType<typeof generateClient<Schema>> | undefined;
const client = () => (cached ??= generateClient<Schema>());

/**
 * Amplify returns errors instead of throwing them; this turns them back into
 * exceptions. T is stated by the caller because Amplify's own inferred field
 * types come out too loose to use with this schema.
 */
function unwrap<T>({ data, errors }: { data: unknown; errors?: { message: string }[] }): T {
  if (errors?.length) throw new Error(errors[0]!.message);
  if (data == null) throw new Error("No response from the server. Please try again.");
  return data as T;
}

export async function myGroups(): Promise<Group[]> {
  return unwrap<Group[]>(await client().queries.myGroups());
}

export async function createGroup(input: {
  name: string;
  budget: number;
  displayName: string;
}): Promise<Group> {
  return unwrap<Group>(await client().mutations.createGroup(input));
}
