import { CfnOutput, Duration, RemovalPolicy, Stack, type StackProps } from "aws-cdk-lib";
import { CfnBudget } from "aws-cdk-lib/aws-budgets";
import { ComparisonOperator, TreatMissingData } from "aws-cdk-lib/aws-cloudwatch";
import { SnsAction } from "aws-cdk-lib/aws-cloudwatch-actions";
import { AttributeType, BillingMode, Table } from "aws-cdk-lib/aws-dynamodb";
import { Code, Function, FunctionUrlAuthType, Runtime } from "aws-cdk-lib/aws-lambda";
import { LogGroup, RetentionDays } from "aws-cdk-lib/aws-logs";
import { Schedule, ScheduleExpression } from "aws-cdk-lib/aws-scheduler";
import { LambdaInvoke } from "aws-cdk-lib/aws-scheduler-targets";
import { Topic } from "aws-cdk-lib/aws-sns";
import { EmailSubscription } from "aws-cdk-lib/aws-sns-subscriptions";
import type { Construct } from "constructs";

interface Props extends StackProps {
  /** The folder that `pnpm build:lambda` fills. */
  code: string;
  /** Who hears about any spending, and when collection stops or the forecast runs short. */
  alertEmail: string;
}

/** Everything Off-Peak runs on, sized to stay inside the free monthly allowances. */
export class OffPeakStack extends Stack {
  constructor(scope: Construct, id: string, { code, alertEmail, ...props }: Props) {
    super(scope, id, props);

    const budget = new CfnBudget(this, "Budget", {
      budget: { budgetType: "COST", timeUnit: "MONTHLY", budgetLimit: { amount: 1, unit: "USD" } },
      notificationsWithSubscribers: [{
        // One cent, because the bill should be nothing.
        notification: { notificationType: "ACTUAL", comparisonOperator: "GREATER_THAN", threshold: 1, thresholdType: "PERCENTAGE" },
        subscribers: [{ subscriptionType: "EMAIL", address: alertEmail }],
      }],
    });

    const table = new Table(this, "Table", {
      partitionKey: { name: "pk", type: AttributeType.STRING },
      sortKey: { name: "sk", type: AttributeType.NUMBER },
      // The free allowance is 25 of each, and only for this billing mode.
      billingMode: BillingMode.PROVISIONED,
      readCapacity: 25,
      writeCapacity: 25,
      // The accuracy record cannot be collected again.
      deletionProtection: true,
      removalPolicy: RemovalPolicy.RETAIN,
    });
    // Nothing that could cost money exists before the alert does.
    table.node.addDependency(budget);

    const run = (name: string, handler: string, timeout: Duration) => new Function(this, name, {
      runtime: Runtime.NODEJS_24_X,
      code: Code.fromAsset(code),
      handler: `lambda.${handler}`,
      memorySize: 512,
      timeout,
      environment: {
        TABLE: table.tableName,
        SOURCE_ADDRESS: "https://api.carbonintensity.org.uk",
        ELEXON_ADDRESS: "https://data.elexon.co.uk/bmrs/api/v1",
      },
      logGroup: new LogGroup(this, `${name}Logs`, { retention: RetentionDays.ONE_MONTH, removalPolicy: RemovalPolicy.DESTROY }),
    });
    // Each allows for the 10 seconds that the source is given to answer.
    const web = run("Web", "web", Duration.seconds(15));
    const collector = run("Collector", "collector", Duration.seconds(30));
    table.grantReadWriteData(web);
    table.grantReadWriteData(collector);

    new Schedule(this, "HalfHourly", {
      schedule: ScheduleExpression.rate(Duration.minutes(30)),
      target: new LambdaInvoke(collector),
    });

    const alerts = new Topic(this, "Alerts");
    alerts.addSubscription(new EmailSubscription(alertEmail));
    alerts.node.addDependency(budget);
    // A success counts as 0 errors, so a lowest value of 1 means that every try in the hour failed.
    collector.metricErrors({ period: Duration.hours(1), statistic: "Minimum" }).createAlarm(this, "CollectionStopped", {
      alarmDescription: "Off-Peak has not collected every forecast in full for six hours. The collector's log says why.",
      threshold: 1,
      comparisonOperator: ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
      evaluationPeriods: 6,
      // No tries at all is also a stop.
      treatMissingData: TreatMissingData.BREACHING,
    }).addAlarmAction(new SnsAction(alerts));

    const { url } = web.addFunctionUrl({ authType: FunctionUrlAuthType.NONE });
    new CfnOutput(this, "Address", { value: url });
  }
}
