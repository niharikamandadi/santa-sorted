import { a, defineData, type ClientSchema } from "@aws-amplify/backend";
import { api } from "../functions/api/resource";

// There are deliberately no a.model() tables here. Models let the browser read
// the database directly; every operation below goes through our Lambda instead.
const schema = a.schema({
  Group: a.customType({
    id: a.id().required(),
    name: a.string().required(),
    budget: a.integer().required(),
    status: a.string().required(),
    isOrganiser: a.boolean().required(),
  }),

  createGroup: a
    .mutation()
    .arguments({
      name: a.string().required(),
      budget: a.integer().required(),
      displayName: a.string().required(),
    })
    .returns(a.ref("Group"))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(api)),

  myGroups: a
    .query()
    .returns(a.ref("Group").array())
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(api)),
});

export type Schema = ClientSchema<typeof schema>;

export const data = defineData({
  schema,
  authorizationModes: { defaultAuthorizationMode: "userPool" },
});
