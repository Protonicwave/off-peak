import assert from "node:assert/strict";
import { test } from "node:test";
import { App } from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { OffPeakStack } from "../src/aws/stack.ts";

const template = Template.fromStack(new OffPeakStack(new App(), "Test", { code: "src/server", alertEmail: "someone@example.com" }));

test("keeps the database inside the free allowance, and keeps its data", () => {
  template.hasResource("AWS::DynamoDB::Table", {
    DeletionPolicy: "Retain",
    Properties: {
      BillingMode: Match.absent(),
      ProvisionedThroughput: { ReadCapacityUnits: 25, WriteCapacityUnits: 25 },
      DeletionProtectionEnabled: true,
    },
  });
});

test("sets the spending alert before anything that could cost money", () => {
  template.hasResourceProperties("AWS::Budgets::Budget", {
    NotificationsWithSubscribers: [{ Subscribers: [{ SubscriptionType: "EMAIL", Address: "someone@example.com" }] }],
  });
  const [budget] = Object.keys(template.findResources("AWS::Budgets::Budget"));
  const [table] = Object.entries(template.findResources("AWS::DynamoDB::Table"));
  assert.deepEqual(table![1].DependsOn, [budget]);
  for (const { Properties } of Object.values(template.findResources("AWS::Lambda::Function"))) {
    assert.deepEqual(Properties.Environment.Variables.TABLE, { Ref: table![0] });
  }
});

test("collects every 30 minutes and lets anyone open the page", () => {
  template.hasResourceProperties("AWS::Scheduler::Schedule", { ScheduleExpression: "rate(30 minutes)", State: "ENABLED" });
  template.hasResourceProperties("AWS::Lambda::Url", { AuthType: "NONE" });
  // Public addresses need both permissions.
  template.hasResourceProperties("AWS::Lambda::Permission", { Action: "lambda:InvokeFunctionUrl", Principal: "*" });
  template.hasResourceProperties("AWS::Lambda::Permission", { Action: "lambda:InvokeFunction", Principal: "*", InvokedViaFunctionUrl: true });
});
