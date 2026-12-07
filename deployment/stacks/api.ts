import { Construct } from "constructs";
import {
  aws_apigateway as apigateway,
  aws_ec2 as ec2,
  aws_iam as iam,
  aws_logs as logs,
  aws_s3 as s3,
  aws_s3_notifications as s3notifications,
  aws_ses as ses,
  aws_sns as sns,
  aws_wafv2 as wafv2,
  CfnOutput,
  Duration,
  RemovalPolicy,
  SecretValue,
  Stack,
} from "aws-cdk-lib";
import { Lambda } from "../constructs/lambda.ts";
import { WafConstruct } from "../constructs/waf.ts";
import { LambdaDynamoEventSource } from "../constructs/lambda-dynamo-event.ts";
import { isLocalStack } from "../local/util.ts";
import { DynamoDBTable } from "../constructs/dynamodb-table.ts";

interface CreateApiComponentsProps {
  scope: Construct;
  stage: string;
  project: string;
  isDev: boolean;
  vpc: ec2.IVpc;
  kafkaAuthorizedSubnets: ec2.ISubnet[];
  tables: DynamoDBTable[];
  brokerString: string;
  mcparFormBucket: s3.IBucket;
  mlrFormBucket: s3.IBucket;
  naaarFormBucket: s3.IBucket;
  launchDarklyServer: string;
  launchDarklyLocalFlags?: string;
}

export function createApiComponents(props: CreateApiComponentsProps) {
  const {
    scope,
    stage,
    project,
    isDev,
    vpc,
    kafkaAuthorizedSubnets,
    tables,
    brokerString,
    mcparFormBucket,
    mlrFormBucket,
    naaarFormBucket,
    launchDarklyServer,
    launchDarklyLocalFlags = '{"local": false, "flags": {}}',
  } = props;

  const service = "app-api";

  const kafkaSecurityGroup = new ec2.SecurityGroup(
    scope,
    "KafkaSecurityGroup",
    {
      vpc,
      description:
        "Security Group for streaming functions. Egress all is set by default.",
      allowAllOutbound: true,
    }
  );

  const logGroup = new logs.LogGroup(scope, "ApiAccessLogs", {
    removalPolicy: isDev ? RemovalPolicy.DESTROY : RemovalPolicy.RETAIN,
    retention: logs.RetentionDays.THREE_YEARS, // exceeds the 30 month requirement
  });

  const api = new apigateway.RestApi(scope, "ApiGatewayRestApi", {
    restApiName: `${stage}-app-api`,
    deploy: true,
    cloudWatchRole: false,
    deployOptions: {
      stageName: stage,
      tracingEnabled: true,
      loggingLevel: isDev
        ? apigateway.MethodLoggingLevel.OFF
        : apigateway.MethodLoggingLevel.INFO,
      // This logs full request headers and bodies, so keep it out of production
      dataTraceEnabled: stage !== "production",
      metricsEnabled: false,
      throttlingBurstLimit: 5000,
      throttlingRateLimit: 10000,
      cachingEnabled: false,
      cacheTtl: Duration.seconds(300),
      cacheDataEncrypted: false,
      accessLogDestination: new apigateway.LogGroupLogDestination(logGroup),
      accessLogFormat: apigateway.AccessLogFormat.custom(
        "requestId: $context.requestId, ip: $context.identity.sourceIp, " +
          "caller: $context.identity.caller, user: $context.identity.user, " +
          "requestTime: $context.requestTime, httpMethod: $context.httpMethod, " +
          "resourcePath: $context.resourcePath, status: $context.status, " +
          "protocol: $context.protocol, responseLength: $context.responseLength"
      ),
    },
    defaultCorsPreflightOptions: {
      allowOrigins: apigateway.Cors.ALL_ORIGINS,
      allowMethods: apigateway.Cors.ALL_METHODS,
    },
  });

  api.addGatewayResponse("Default4XXResponse", {
    type: apigateway.ResponseType.DEFAULT_4XX,
    responseHeaders: {
      "Access-Control-Allow-Origin": "'*'",
      "Access-Control-Allow-Headers": "'*'",
    },
  });

  api.addGatewayResponse("InvalidSignatureResponse", {
    type: apigateway.ResponseType.INVALID_SIGNATURE,
    responseHeaders: {
      "Access-Control-Allow-Origin": "'*'",
      "Access-Control-Allow-Headers": "'*'",
    },
    // API Gateway's default bodies for this say more than a caller needs
    templates: { "application/json": '{"message":"Forbidden"}' },
  });

  api.addGatewayResponse("AccessDeniedResponse", {
    type: apigateway.ResponseType.ACCESS_DENIED,
    responseHeaders: {
      "Access-Control-Allow-Origin": "'*'",
      "Access-Control-Allow-Headers": "'*'",
    },
    // API Gateway's default bodies for this say more than a caller needs
    templates: { "application/json": '{"message":"Forbidden"}' },
  });

  api.addGatewayResponse("Default5XXResponse", {
    type: apigateway.ResponseType.DEFAULT_5XX,
    responseHeaders: {
      "Access-Control-Allow-Origin": "'*'",
      "Access-Control-Allow-Headers": "'*'",
    },
  });

  const environment = {
    NODE_OPTIONS: "--enable-source-maps",
    brokerString,
    STAGE: stage,
    launchDarklyServer,
    launchDarklyLocalFlags,
    MCPAR_FORM_BUCKET: mcparFormBucket.bucketName,
    MLR_FORM_BUCKET: mlrFormBucket.bucketName,
    NAAAR_FORM_BUCKET: naaarFormBucket.bucketName,
    ...Object.fromEntries(
      tables.map((table) => [`${table.node.id}Table`, table.table.tableName])
    ),
    ...(isLocalStack && {
      // Deployed stages get these from setCognitoEnvironment; locally, use .env
      COGNITO_USER_POOL_ID: process.env.COGNITO_USER_POOL_ID,
      COGNITO_USER_POOL_CLIENT_ID: process.env.COGNITO_USER_POOL_CLIENT_ID,
    }),
    ...(!isDev
      ? { SES_CONFIGURATION_SET: `${project}-${stage}-email-configuration-set` }
      : {}),
  };

  let sesPolicy = new iam.PolicyStatement({
    effect: iam.Effect.DENY,
    actions: ["ses:SendEmail", "ses:SendRawEmail"],
    resources: ["*"],
  });
  if (!isDev) {
    const topic = new sns.Topic(scope, `${project}-${stage}-failedEmailTopic`);
    new sns.Subscription(scope, `${project}-${stage}-email-subscription`, {
      topic,
      endpoint: "mdct-integrations@coforma.io",
      protocol: sns.SubscriptionProtocol.EMAIL,
    });

    const configSet = new ses.ConfigurationSet(
      scope,
      `${project}-${stage}-email-configuration-set`,
      {
        sendingEnabled: true,
        configurationSetName: `${project}-${stage}-email-configuration-set`,
        reputationMetrics: true,
      }
    );

    configSet.addEventDestination("sns", {
      destination: ses.EventDestination.snsTopic(topic),
      configurationSetEventDestinationName: `${project}-${stage}-email-topic`,
      enabled: true,
      events: [
        ses.EmailSendingEvent.REJECT,
        ses.EmailSendingEvent.BOUNCE,
        ses.EmailSendingEvent.COMPLAINT,
      ],
    });

    // BYO DKIM for mdct.cms.gov, selector "mdct".
    // Before deploy, put the one-line base64 private key (no PEM headers) in
    // secret `${project}-default` under dkimPrivateKey. Publish the matching
    // public key at mdct._domainkey.mdct.cms.gov. CloudFormation resolves the
    // private key at deploy time; rotating it requires a stack update.
    const senderDomain = "mdct.cms.gov";
    const senderIdentity = new ses.EmailIdentity(
      scope,
      "SenderDomainIdentity",
      {
        identity: ses.Identity.domain(senderDomain),
        configurationSet: configSet,
        dkimIdentity: ses.DkimIdentity.byoDkim({
          privateKey: SecretValue.secretsManager(`${project}-default`, {
            jsonField: "dkimPrivateKey",
          }),
          selector: "mdct",
        }),
      }
    );
    senderIdentity.applyRemovalPolicy(RemovalPolicy.RETAIN);

    sesPolicy = new iam.PolicyStatement({
      effect: iam.Effect.ALLOW,
      actions: ["ses:SendEmail", "ses:SendRawEmail"],
      resources: [
        `arn:aws:ses:us-east-1:${Stack.of(scope).account}:identity/${senderDomain}`,
        `arn:aws:ses:us-east-1:${Stack.of(scope).account}:configuration-set/${configSet.configurationSetName}`,
      ],
    });
  }

  const commonProps = {
    brokerString,
    stackName: `${service}-${stage}`,
    api,
    environment,
    isDev,
    tables,
    buckets: [mcparFormBucket, mlrFormBucket, naaarFormBucket],
  };

  const apiLambdas = [
    new Lambda(scope, "fetchBanner", {
      entry: "services/app-api/handlers/banners/fetch.ts",
      handler: "fetchBanner",
      path: "/banners",
      method: "GET",
      ...commonProps,
    }),
    new Lambda(scope, "createBanner", {
      entry: "services/app-api/handlers/banners/create.ts",
      handler: "createBanner",
      path: "/banners",
      method: "POST",
      ...commonProps,
    }),
    new Lambda(scope, "deleteBanner", {
      entry: "services/app-api/handlers/banners/delete.ts",
      handler: "deleteBanner",
      path: "/banners/{bannerId}",
      method: "DELETE",
      ...commonProps,
    }),
    new Lambda(scope, "fetchReport", {
      entry: "services/app-api/handlers/reports/fetch.ts",
      handler: "fetchReport",
      path: "/reports/{reportType}/{state}/{id}",
      method: "GET",
      ...commonProps,
    }),
    new Lambda(scope, "fetchReportsByState", {
      entry: "services/app-api/handlers/reports/fetch.ts",
      handler: "fetchReportsByState",
      path: "/reports/{reportType}/{state}",
      method: "GET",
      timeout: Duration.seconds(30),
      ...commonProps,
    }),
    new Lambda(scope, "archiveReport", {
      entry: "services/app-api/handlers/reports/archive.ts",
      handler: "archiveReport",
      path: "/reports/archive/{reportType}/{state}/{id}",
      method: "PUT",
      ...commonProps,
    }),
    new Lambda(scope, "releaseReport", {
      entry: "services/app-api/handlers/reports/release.ts",
      handler: "releaseReport",
      path: "/reports/release/{reportType}/{state}/{id}",
      method: "PUT",
      ...commonProps,
    }),
    new Lambda(scope, "createReport", {
      entry: "services/app-api/handlers/reports/create.ts",
      handler: "createReport",
      path: "/reports/{reportType}/{state}",
      method: "POST",
      ...commonProps,
    }),
    new Lambda(scope, "updateReport", {
      entry: "services/app-api/handlers/reports/update.ts",
      handler: "updateReport",
      path: "/reports/{reportType}/{state}/{id}",
      method: "PUT",
      memorySize: 2048,
      timeout: Duration.seconds(30),
      ...commonProps,
    }),
    new Lambda(scope, "submitReport", {
      entry: "services/app-api/handlers/reports/submit.ts",
      handler: "submitReport",
      path: "/reports/submit/{reportType}/{state}/{id}",
      method: "POST",
      memorySize: 2048,
      timeout: Duration.seconds(30),
      additionalPolicies: [sesPolicy],
      ...commonProps,
    }),
    new Lambda(scope, "recalculateReport", {
      entry: "services/app-api/handlers/reports/recalculate.ts",
      handler: "recalculateReport",
      path: "/reports/recalculate/{reportType}/{state}/{id}",
      method: "PUT",
      memorySize: 2048,
      timeout: Duration.seconds(30),
      ...commonProps,
    }),
  ];

  new LambdaDynamoEventSource(scope, "postKafkaData", {
    entry: "services/app-api/handlers/kafka/post/postKafkaData.ts",
    handler: "handler",
    timeout: Duration.seconds(120),
    memorySize: 2048,
    retryAttempts: 2,
    vpc,
    vpcSubnets: { subnets: kafkaAuthorizedSubnets },
    securityGroups: [kafkaSecurityGroup],
    ...commonProps,
    environment: {
      topicNamespace: isDev ? `--${project}--${stage}--` : "",
      ...commonProps.environment,
    },
    tables: tables.filter((table) =>
      ["McparReports", "MlrReports", "NaaarReports"].includes(table.node.id)
    ),
  });

  const bucketLambdaProps = {
    timeout: Duration.seconds(120),
    memorySize: 2048,
    vpc,
    vpcSubnets: { subnets: kafkaAuthorizedSubnets },
    securityGroups: [kafkaSecurityGroup],
    ...commonProps,
    environment: {
      topicNamespace: isDev ? `--${project}--${stage}--` : "",
      ...commonProps.environment,
    },
  };

  const postNaaarBucketData = new Lambda(scope, "postNaaarBucketData", {
    entry: "services/app-api/handlers/kafka/post/postKafkaData.ts",
    handler: "handler",
    ...bucketLambdaProps,
  });

  naaarFormBucket.addEventNotification(
    s3.EventType.OBJECT_CREATED,
    new s3notifications.LambdaDestination(postNaaarBucketData.lambda),
    { suffix: ".json" }
  );

  naaarFormBucket.addEventNotification(
    s3.EventType.OBJECT_TAGGING_PUT,
    new s3notifications.LambdaDestination(postNaaarBucketData.lambda),
    { suffix: ".json" }
  );

  const postMlrBucketData = new Lambda(scope, "postMlrBucketData", {
    entry: "services/app-api/handlers/kafka/post/postKafkaData.ts",
    handler: "handler",
    ...bucketLambdaProps,
  });

  mlrFormBucket.addEventNotification(
    s3.EventType.OBJECT_CREATED,
    new s3notifications.LambdaDestination(postMlrBucketData.lambda),
    { suffix: ".json" }
  );

  mlrFormBucket.addEventNotification(
    s3.EventType.OBJECT_TAGGING_PUT,
    new s3notifications.LambdaDestination(postMlrBucketData.lambda),
    { suffix: ".json" }
  );

  const postMcparBucketData = new Lambda(scope, "postMcparBucketData", {
    entry: "services/app-api/handlers/kafka/post/postKafkaData.ts",
    handler: "handler",
    ...bucketLambdaProps,
  });

  mcparFormBucket.addEventNotification(
    s3.EventType.OBJECT_CREATED,
    new s3notifications.LambdaDestination(postMcparBucketData.lambda),
    { suffix: ".json" }
  );

  mcparFormBucket.addEventNotification(
    s3.EventType.OBJECT_TAGGING_PUT,
    new s3notifications.LambdaDestination(postMcparBucketData.lambda),
    { suffix: ".json" }
  );

  const setCognitoEnvironment = (
    userPoolId: string,
    userPoolClientId: string
  ) => {
    for (const { lambda } of apiLambdas) {
      lambda.addEnvironment("COGNITO_USER_POOL_ID", userPoolId);
      lambda.addEnvironment("COGNITO_USER_POOL_CLIENT_ID", userPoolClientId);
    }
  };

  if (!isLocalStack) {
    const waf = new WafConstruct(
      scope,
      "ApiWafConstruct",
      {
        name: `${project}-${stage}-${service}`,
        blockRequestBodyOver8KB: false,
      },
      "REGIONAL"
    );

    new wafv2.CfnWebACLAssociation(scope, "WebACLAssociation", {
      resourceArn: api.deploymentStage.stageArn,
      webAclArn: waf.webAcl.attrArn,
    });
  }

  const apiGatewayRestApiUrl = api.url.slice(0, -1);

  new CfnOutput(scope, "ApiUrl", {
    value: apiGatewayRestApiUrl,
  });

  return {
    restApiId: api.restApiId,
    apiGatewayRestApiUrl,
    setCognitoEnvironment,
  };
}
