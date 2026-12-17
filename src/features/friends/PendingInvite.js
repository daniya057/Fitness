import { useEffect, useRef } from "react";
import { useAuth } from "../auth/AuthContext";
import { takePendingInvite } from "./invite";

export function PendingInvite() {
  const { user, requestFriend } = useAuth();
  const sent = useRef("");

  useEffect(() => {
    if (!user?.id) {
      return undefined;
    }
    let alive = true;
    takePendingInvite().then((id) => {
      if (!alive || !id || id === user.id || sent.current === id) {
        return;
      }
      sent.current = id;
      requestFriend(id).catch(() => {});
    });
    return () => {
      alive = false;
    };
  }, [user?.id, requestFriend]);

  return null;
}
