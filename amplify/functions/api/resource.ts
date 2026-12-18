import { defineFunction } from "@aws-amplify/backend";

/** The one Lambda that handles every request. It sits in the data stack because the API calls it. */
export const api = defineFunction({
  name: "api",
  entry: "./handler.ts",
  timeoutSeconds: 15,
  resourceGroupName: "data",
});
