import { defineBackend } from "@aws-amplify/backend";
import { AttributeType, BillingMode, ProjectionType, Table } from "aws-cdk-lib/aws-dynamodb";
import { auth } from "./auth/resource";
import { data } from "./data/resource";
import { api } from "./functions/api/resource";

const backend = defineBackend({ auth, data, api });

// Keep the key and index names in step with functions/api/testTable.ts.
const table = new Table(backend.createStack("SantaTable"), "Table", {
  partitionKey: { name: "pk", type: AttributeType.STRING },
  sortKey: { name: "sk", type: AttributeType.STRING },
  billingMode: BillingMode.PAY_PER_REQUEST,
});
table.addGlobalSecondaryIndex({
  indexName: "byUser",
  partitionKey: { name: "userId", type: AttributeType.STRING },
  projectionType: ProjectionType.KEYS_ONLY,
});
table.addGlobalSecondaryIndex({
  indexName: "byInvite",
  partitionKey: { name: "inviteCode", type: AttributeType.STRING },
  projectionType: ProjectionType.KEYS_ONLY,
});

// Only the Lambda may touch the table.
table.grantReadWriteData(backend.api.resources.lambda);
backend.api.addEnvironment("TABLE_NAME", table.tableName);
