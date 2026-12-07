import { logger } from "../debugging/debug-lib";
import sesLib from "./ses-lib";

export const sendEmail = async (reportMetadata: any) => {
  const emailTemplate = {
    Source: "MDCT_NoReply@mdct.cms.gov",
    Destination: {
      ToAddresses: ["test@example.com"],
    },
    Message: {
      Body: {
        Text: {
          Data: "Test email content",
        },
      },
      Subject: {
        Data: `[TEST] ${reportMetadata.reportType} Report ${reportMetadata.submissionName || reportMetadata.programName} submitted`,
      },
    },
  };

  try {
    await sesLib.sendSesEmail(emailTemplate);
    logger.info("Sent email successfully");
  } catch (error) {
    logger.error("Sending email failed", error);
  }
};
