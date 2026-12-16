import { createContext, useContext } from "react";
import type { IContext } from "@microsoft/power-apps/app";

export const HostCtx = createContext<IContext | undefined>(undefined);
export const useHostContext = () => useContext(HostCtx);
