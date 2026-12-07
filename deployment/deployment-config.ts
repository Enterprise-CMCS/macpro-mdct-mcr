import { isLocalStack } from "./local/util.ts";
import { getSecret } from "./utils/secrets-manager.ts";

export interface DeploymentConfigProperties {
  bootstrapUsersPassword?: string;
  brokerString: string;
  cloudfrontCertificateArn?: string;
  cloudfrontDomainName?: string;
  isDev: boolean;
  kafkaAuthorizedSubnetIds: string;
  launchDarklyClient: string;
  launchDarklyServer: string;
  oktaMetadataUrl: string;
  project: string;
  redirectSignout: string;
  secureCloudfrontDomainName?: string;
  stage: string;
  userPoolDomainPrefix?: string;
  vpcName: string;
  dkimPrivateKey?: string;
  /*
   * vpnIpSetArn?: string;
   * vpnIpv6SetArn?: string;
   */
}

export const determineDeploymentConfig = async (stage: string) => {
  const project = process.env.PROJECT!;
  const isDev = isLocalStack || !["main", "val", "production"].includes(stage);
  const defaultSecret = await loadDefaultSecret(project, stage);
  const secretConfigOptions = {
    ...defaultSecret,
    ...(await loadStageSecret(project, stage)),
  };

  const config = {
    project,
    stage,
    isDev,
    ...secretConfigOptions,
  };
  if (config.cloudfrontDomainName) {
    config.secureCloudfrontDomainName = `https://${config.cloudfrontDomainName}/`;
  }

  if (stage != "bootstrap") {
    validateConfig(config);
  }

  if (!config.isDev) {
    assertDkimPrivateKey(defaultSecret.dkimPrivateKey);
  }
  // The identity reads this from Secrets Manager at deploy time. Drop it so the
  // private key is not carried on the stack props.
  delete config.dkimPrivateKey;

  return config;
};

export const loadDefaultSecret = async (project: string, stage?: string) => {
  if (stage === "bootstrap") {
    return {};
  } else {
    return JSON.parse((await getSecret(`${project}-default`))!);
  }
};

const loadStageSecret = async (project: string, stage: string) => {
  const secretName = `${project}-${stage}`;
  try {
    return JSON.parse((await getSecret(secretName))!);
  } catch (error: any) {
    console.warn(
      `Optional stage secret "${secretName}" not found: ${error.message}`
    );
    return {};
  }
};

function validateConfig(config: {
  [key: string]: any;
}): asserts config is DeploymentConfigProperties {
  const expectedKeys = [
    "brokerString",
    "kafkaAuthorizedSubnetIds",
    "launchDarklyClient",
    "launchDarklyServer",
    "oktaMetadataUrl",
    "project",
    "redirectSignout",
    "stage",
    "vpcName",
  ];

  const invalidKeys = expectedKeys.filter(
    (key) => !config[key] || typeof config[key] !== "string"
  );

  if (invalidKeys.length > 0) {
    throw new Error(
      `The following deployment config keys are missing or invalid: ${invalidKeys}`
    );
  }
}

function assertDkimPrivateKey(value: unknown): asserts value is string {
  const isOneLineKey =
    typeof value === "string" &&
    value.length > 0 &&
    !value.includes("BEGIN") && // pragma: allowlist secret
    !/\s/.test(value);
  if (!isOneLineKey) {
    throw new Error(
      'dkimPrivateKey is missing or invalid in the project default secret; store the one-line base64 private key (no PEM headers) under "dkimPrivateKey" before deploying main, val, or production'
    );
  }
}
