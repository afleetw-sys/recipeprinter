/**
 * What the split button's main half does: the last of Print, PDF, PNG and JPG
 * this browser used (lib/printPrimaryAction), read after mount so the server's
 * Print and the first client render agree. Out of the print page in A-3,
 * called where its effect ran.
 */
import { useEffect, useState } from "react";
import { readPrintPrimaryAction, rememberPrintPrimaryAction, type PrintPrimaryAction } from "@/lib/printPrimaryAction";

export function usePrintPrimary() {
  const [storedPrintPrimary, setStoredPrintPrimary] = useState<PrintPrimaryAction>("print");
  useEffect(() => {
    setStoredPrintPrimary(readPrintPrimaryAction());
  }, []);
  function choosePrintPrimary(action: PrintPrimaryAction) {
    rememberPrintPrimaryAction(action);
    setStoredPrintPrimary(action);
  }

  return { storedPrintPrimary, choosePrintPrimary };
}
