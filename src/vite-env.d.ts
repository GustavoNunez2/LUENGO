/// <reference types="vite/client" />
import { LuengoIpcApi } from '../shared/types';

declare global {
  interface Window {
    luengoApi: LuengoIpcApi;
  }
}

export {};
