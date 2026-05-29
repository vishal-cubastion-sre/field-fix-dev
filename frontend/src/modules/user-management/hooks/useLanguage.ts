import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../../context/AuthContext";

/**
 * Translation helper for user-management legacy JSX (flat keys map to `userManagement.*`).
 * Uses a fixed translator for the active profile language (including `ja`).
 */
export const useLanguage = () => {
  const { language } = useAuth();
  const { i18n } = useTranslation();
  const currentLanguage = (language || i18n.language || "en") as string;

  const translate = useCallback(
    (key: string) => i18n.getFixedT(currentLanguage)("userManagement." + key),
    [i18n, currentLanguage]
  );

  return {
    language: currentLanguage,
    t: translate,
  };
};
