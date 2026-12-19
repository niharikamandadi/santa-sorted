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

  Invite: a.customType({
    groupId: a.id().required(),
    name: a.string().required(),
    budget: a.integer().required(),
    isOpen: a.boolean().required(),
    alreadyJoined: a.boolean().required(),
  }),

  Member: a.customType({
    id: a.id().required(),
    name: a.string().required(),
    isYou: a.boolean().required(),
    isOrganiser: a.boolean().required(),
  }),

  Giftee: a.customType({
    id: a.id().required(),
    name: a.string().required(),
    wishlist: a.string().array().required(),
    changed: a.boolean().required(),
    bought: a.boolean().required(),
  }),

  GroupDetails: a.customType({
    id: a.id().required(),
    name: a.string().required(),
    budget: a.integer().required(),
    status: a.string().required(),
    isOrganiser: a.boolean().required(),
    inviteCode: a.string(),
    members: a.ref("Member").array().required(),
    expectedMembers: a.integer(),
    wishlistCount: a.integer().required(),
    myWishlist: a.string().array().required(),
    myOffLimits: a.string().array().required(),
    myGiftee: a.ref("Giftee"),
    exchangeDate: a.string(),
    giftsReady: a.integer(),
  }),

  Message: a.customType({
    fromMe: a.boolean().required(),
    text: a.string().required(),
  }),

  SantaChat: a.customType({
    chatId: a.id().required(),
    messages: a.ref("Message").array().required(),
  }),

  MyChats: a.customType({
    withGiftee: a.ref("Message").array().required(),
    withSanta: a.ref("SantaChat"),
  }),

  createGroup: a
    .mutation()
    .arguments({
      name: a.string().required(),
      budget: a.integer().required(),
      displayName: a.string().required(),
      expectedMembers: a.integer(),
    })
    .returns(a.ref("Group"))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(api)),

  myGroups: a
    .query()
    .returns(a.ref("Group").array())
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(api)),

  viewInvite: a
    .query()
    .arguments({ inviteCode: a.string().required() })
    .returns(a.ref("Invite"))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(api)),

  joinGroup: a
    .mutation()
    .arguments({ inviteCode: a.string().required(), displayName: a.string().required() })
    .returns(a.ref("Group"))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(api)),

  groupDetails: a
    .query()
    .arguments({ groupId: a.id().required() })
    .returns(a.ref("GroupDetails"))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(api)),

  saveWishlist: a
    .mutation()
    .arguments({ groupId: a.id().required(), items: a.string().array().required() })
    .returns(a.string().array())
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(api)),

  saveOffLimits: a
    .mutation()
    .arguments({ groupId: a.id().required(), memberIds: a.string().array().required() })
    .returns(a.string().array())
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(api)),

  runDraw: a
    .mutation()
    .arguments({ groupId: a.id().required() })
    .returns(a.ref("GroupDetails"))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(api)),

  removeMember: a
    .mutation()
    .arguments({ groupId: a.id().required(), memberId: a.id().required() })
    .returns(a.ref("GroupDetails"))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(api)),

  setGiftBought: a
    .mutation()
    .arguments({
      groupId: a.id().required(),
      gifteeId: a.id().required(),
      bought: a.boolean().required(),
    })
    .returns(a.ref("GroupDetails"))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(api)),

  setExchangeDate: a
    .mutation()
    .arguments({ groupId: a.id().required(), date: a.string() })
    .returns(a.ref("GroupDetails"))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(api)),

  myChats: a
    .query()
    .arguments({ groupId: a.id().required() })
    .returns(a.ref("MyChats"))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(api)),

  sendMessage: a
    .mutation()
    .arguments({
      groupId: a.id().required(),
      gifteeId: a.id(),
      chatId: a.id(),
      text: a.string().required(),
    })
    .returns(a.ref("MyChats"))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(api)),
});

export type Schema = ClientSchema<typeof schema>;

export const data = defineData({
  schema,
  authorizationModes: { defaultAuthorizationMode: "userPool" },
});
