import { useContext } from "react";
import { ReelBridgeContext } from "../context/reelBridgeContextDef";

export function useReelBridge() {
  const context = useContext(ReelBridgeContext);
  if (!context) {
    throw new Error("useReelBridge must be used within a ReelBridgeProvider");
  }
  return context;
}
