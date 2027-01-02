import { SearchIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { useBrands } from "#features/brands";
import { useShortcut } from "#shared/hooks/use-shortcut";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@mora/ui/components/input-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@mora/ui/components/select";

import type { ProjectsSearch } from "./projects-search";

/** Wait after the last key, so the list is not read again with each one. */
const TYPING_PAUSE = 150;

/** Search by name and filter by brand. */
export function ProjectFilters({
  value,
  onValueChange,
}: {
  value: ProjectsSearch;
  onValueChange: (value: ProjectsSearch) => void;
}) {
  const { t } = useTranslation();
  const { data: brands = [] } = useBrands();
  const { search, brand } = value;
  const field = useRef<HTMLInputElement>(null);
  useShortcut("searchProjects", () => field.current?.select());

  // The address changes a little after the field, which must answer at once.
  const [text, setText] = useState(search ?? "");
  const [applied, setApplied] = useState(search);
  if (search !== applied) {
    setApplied(search);
    // Cleared from outside, by the button or the navigation.
    if (search === undefined) setText("");
  }
  useEffect(() => {
    const next = text.trim() || undefined;
    if (next === search) return undefined;
    const timer = setTimeout(
      () => onValueChange({ search: next, brand }),
      TYPING_PAUSE,
    );
    return () => clearTimeout(timer);
  }, [text, search, brand, onValueChange]);

  const options = [
    { value: null, label: t("projects.allBrands") },
    ...brands.map(({ id, name }) => ({ value: id, label: name })),
  ];
  return (
    <>
      <InputGroup className="w-60">
        <InputGroupAddon>
          <SearchIcon />
        </InputGroupAddon>
        <InputGroupInput
          ref={field}
          type="search"
          aria-label={t("projects.search")}
          placeholder={t("projects.search")}
          autoComplete="off"
          value={text}
          onChange={(event) => setText(event.target.value)}
          className="[&::-webkit-search-cancel-button]:hidden"
        />
      </InputGroup>
      <Select
        items={options}
        value={brand ?? null}
        onValueChange={(next) =>
          onValueChange({
            search: text.trim() || undefined,
            brand: next ?? undefined,
          })
        }
      >
        <SelectTrigger
          aria-label={t("projects.brand")}
          className="max-w-60 gap-2 px-3"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent align="end" alignItemWithTrigger={false}>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </>
  );
}
