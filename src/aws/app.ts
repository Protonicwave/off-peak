/* node:coverage disable */ // Only names the stack and reads its settings.
import { App } from "aws-cdk-lib";
import { OffPeakStack } from "./stack.ts";

const alertEmail = process.env.ALERT_EMAIL;
if (!alertEmail) throw new Error("Set ALERT_EMAIL to the address that should hear about any spending");

new OffPeakStack(new App(), "OffPeak", { env: { region: "eu-west-2" }, code: "build", alertEmail });
