import * as ScreenOrientation from "expo-screen-orientation";

// Несколько экранов просят портрет: снимаем блокировку только когда ушёл последний.
let holders = 0;

export function lockPortrait() {
  holders += 1;
  if (holders > 1) {
    return Promise.resolve();
  }
  return ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
}

export function unlockPortrait() {
  holders = Math.max(0, holders - 1);
  if (holders > 0) {
    return Promise.resolve();
  }
  return ScreenOrientation.unlockAsync();
}
