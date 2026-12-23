import { callPhoton, type PhotonToken } from "./call-photon.ts";
import { PhotonApiError } from "./errors.ts";
import { photonErrorCode } from "./photon-error-code.ts";
import {
  operationInProgress,
  photonOperationSchema,
  telegramOperationReadSchema,
  type TelegramOperationRead,
} from "./telegram-schemas.ts";

/**
 * Starts Photon's Telegram bot setup, or continues the one already in progress (Photon refuses a second with TELEGRAM_PROVISION_IN_PROGRESS and names it), as Photon's CLI does.
 * An operation that is already over is read again, so its bot comes back with it.
 */
export async function startTelegramBot(
  token: PhotonToken,
  projectId: string,
): Promise<TelegramOperationRead> {
  const platforms = `/v1/projects/${encodeURIComponent(projectId)}/platforms`;
  const read = (operationId: string) =>
    callPhoton({
      token,
      method: "GET",
      path: `${platforms}/operations/${encodeURIComponent(operationId)}`,
      schema: telegramOperationReadSchema,
      step: "channels",
    });
  const connect = (): Promise<TelegramOperationRead> =>
    callPhoton({
      token,
      method: "POST",
      path: `${platforms}/telegram/bots`,
      body: {},
      schema: photonOperationSchema,
      step: "channels",
    }).then((operation) => ({ operation }));
  const started = await connect().catch(async (error: Error) => {
    const operationId =
      error.cause instanceof PhotonApiError
        ? error.cause.operationId
        : undefined;
    if (
      photonErrorCode(error) !== "TELEGRAM_PROVISION_IN_PROGRESS" ||
      operationId === undefined
    )
      throw error;
    const unfinished = await read(operationId);
    return operationInProgress(unfinished.operation.state)
      ? unfinished
      : connect();
  });
  return operationInProgress(started.operation.state) ||
    started.resource !== undefined
    ? started
    : read(started.operation.operationId);
}
