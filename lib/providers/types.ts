export type SmsRequest = {
  from: string;
  to: string;
  body: string;
};

export type SendResult = {
  providerMessageId: string | null;
};

export type TelephonyAdapter = {
  id: "plivo" | "twilio";
  sendSms(credential: string, request: SmsRequest): Promise<SendResult>;
};

export type EmailRequest = {
  from: string;
  to: string;
  subject: string;
  body: string;
};
