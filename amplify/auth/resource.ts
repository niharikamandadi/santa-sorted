import { defineAuth } from "@aws-amplify/backend";

/** Cognito login: email and password, with a code emailed at sign-up. */
export const auth = defineAuth({ loginWith: { email: true } });
