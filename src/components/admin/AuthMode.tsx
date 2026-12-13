"use client";

import { createContext, useContext } from "react";
import { can, type Permission, type SessionUser } from "@/lib/permissions";

export type Access = Pick<SessionUser, "role" | "permissions"> | null;
export const AuthModeContext = createContext<Access>(null);

export function usePermission(permission: Permission) {
  return can(useContext(AuthModeContext), permission);
}
