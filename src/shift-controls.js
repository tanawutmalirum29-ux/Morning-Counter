/** UI restarts must not interrupt a take or its final rendered hold.
 * The recording SDK's explicit prepareRestart callback is intentionally separate.
 */
export function canRestartFromUI({
  ready=false,preparing=false,recordingBusy=false,capturePending=false,
  status='ready',closingHeldSeconds=0,
}={}) {
  return Boolean(ready&&!preparing&&!recordingBusy&&!capturePending&&
    (status!=='complete'||closingHeldSeconds>=3));
}
