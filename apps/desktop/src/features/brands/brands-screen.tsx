import { useNavigate, useSearch } from "@tanstack/react-router";
import { PaletteIcon, PlusIcon } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { ConfirmDialog } from "#shared/components/confirm-dialog";
import { NameDialog } from "#shared/components/name-dialog";
import type { Brand, Id } from "@mora/core";
import { Button } from "@mora/ui/components/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@mora/ui/components/empty";
import { Skeleton } from "@mora/ui/components/skeleton";

import { BrandColorStrip } from "./brand-color-strip";
import { BrandList } from "./brand-list";
import { BrandLogoCard } from "./brand-logo-card";
import { BrandSamplePiece } from "./brand-sample-piece";
import { BrandSettingsCard } from "./brand-settings-card";
import { BrandTypographyCard } from "./brand-typography-card";
import {
  useBrandCounts,
  useBrands,
  useCreateBrand,
  useDeleteBrand,
  useRemoveBrandLogo,
  useSetBrandLogo,
  useUpdateBrand,
} from "./use-brands";

/** Every brand of the user, with live editing and sample piece preview. */
export function BrandsScreen() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const search = useSearch({ from: "/main/brands" });
  const { data: brands } = useBrands();
  const { data: counts = {} } = useBrandCounts();
  const createBrand = useCreateBrand();
  const deleteBrand = useDeleteBrand();
  const removeLogo = useRemoveBrandLogo();

  const [isCreating, setIsCreating] = useState(false);
  const [renaming, setRenaming] = useState<Brand | null>(null);
  const [deleting, setDeleting] = useState<Brand | null>(null);
  const updateBrand = useUpdateBrand();

  const selectBrand = (id: Id | undefined) =>
    void navigate({
      to: ".",
      search: (previous) => ({ ...previous, brand: id }),
      replace: true,
    });

  const selected =
    brands?.find((brand) => brand.id === search.brand) ?? brands?.[0] ?? null;

  const addButton = (
    <Button onClick={() => setIsCreating(true)}>
      <PlusIcon data-icon="inline-start" />
      {t("brands.add")}
    </Button>
  );

  const handleCreate = (name: string) => {
    createBrand.mutate(
      {
        name,
        logoId: null,
        colors: [
          { name: t("brands.defaultColorNames.primary"), value: "#5b2fb8" },
          { name: t("brands.defaultColorNames.secondary"), value: "#1f5f8b" },
          { name: t("brands.defaultColorNames.accent"), value: "#a86a12" },
        ],
        titleFont: "DM Sans",
        textFont: "Manrope",
        sourceText: "",
        showLogoOnExport: true,
        useInNewProjects: false,
      },
      {
        onSuccess: (created) => selectBrand(created.id),
      },
    );
  };

  return (
    <main className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-10 pt-8 pb-10">
      <div className="flex items-center gap-2">
        <h1 className="flex-1 font-heading text-2xl font-medium">
          {t("navigation.brands")}
        </h1>
        {addButton}
      </div>

      {!brands && <LoadingState />}

      {brands && brands.length === 0 && (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <PaletteIcon />
            </EmptyMedia>
            <EmptyTitle className="text-base">
              {t("brands.emptyTitle")}
            </EmptyTitle>
            <EmptyDescription>{t("brands.emptyDescription")}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>{addButton}</EmptyContent>
        </Empty>
      )}

      {brands && brands.length > 0 && selected && (
        <div className="flex flex-col gap-8 lg:flex-row">
          <BrandList
            brands={brands}
            counts={counts}
            selectedId={selected.id}
            onSelect={selectBrand}
            onRename={setRenaming}
            onRemoveLogo={(brand) => removeLogo.mutate(brand.id)}
            onDelete={setDeleting}
          />
          <BrandEditor key={selected.id} brand={selected} />
        </div>
      )}

      {isCreating && (
        <NameDialog
          title={t("brands.newTitle")}
          label={t("brands.name")}
          open={isCreating}
          onSubmitName={handleCreate}
          onClose={() => setIsCreating(false)}
        />
      )}

      {renaming && (
        <NameDialog
          title={t("brands.renameTitle")}
          label={t("brands.name")}
          initialName={renaming.name}
          open={true}
          onSubmitName={(name) => {
            if (name !== renaming.name)
              updateBrand.mutate({
                id: renaming.id,
                changes: { name },
                renamed: true,
              });
          }}
          onClose={() => setRenaming(null)}
        />
      )}

      {deleting && (
        <ConfirmDialog
          title={t("brands.deleteTitle", { name: deleting.name })}
          description={
            counts[deleting.id]
              ? t("brands.deleteUsed", { count: counts[deleting.id] })
              : t("brands.deleteDescription")
          }
          action={t("brands.deleteAction")}
          open={true}
          onConfirm={() => {
            deleteBrand.mutate(deleting);
            if (deleting.id === selected?.id) {
              const next = brands?.find((item) => item.id !== deleting.id);
              selectBrand(next?.id);
            }
          }}
          onClose={() => setDeleting(null)}
        />
      )}
    </main>
  );
}

/** Keeps draft color and source changes local while dragging or typing so DB writes happen only on confirm. */
function BrandEditor({ brand }: { brand: Brand }) {
  const updateBrand = useUpdateBrand();
  const setLogo = useSetBrandLogo();

  const [draftColors, setDraftColors] = useState(brand.colors);
  const [syncedColors, setSyncedColors] = useState(brand.colors);
  if (brand.colors !== syncedColors) {
    setSyncedColors(brand.colors);
    setDraftColors(brand.colors);
  }

  const [draftSource, setDraftSource] = useState(brand.sourceText);
  const [syncedSource, setSyncedSource] = useState(brand.sourceText);
  if (brand.sourceText !== syncedSource) {
    setSyncedSource(brand.sourceText);
    setDraftSource(brand.sourceText);
  }

  const draft: Brand = {
    ...brand,
    colors: draftColors,
    sourceText: draftSource,
  };

  return (
    <div className="@container min-w-0 flex-1">
      <div className="grid grid-cols-1 gap-4 @[720px]:grid-cols-12 @[720px]:grid-rows-[264px_184px_auto]">
        <BrandLogoCard
          brand={draft}
          busy={setLogo.isPending}
          onLogo={(logo) => setLogo.mutate({ id: brand.id, logo })}
        />
        <BrandSamplePiece brand={draft} />
        <BrandColorStrip
          colors={draftColors}
          onDraftChange={setDraftColors}
          onCommit={(colors) =>
            updateBrand.mutate({ id: brand.id, changes: { colors } })
          }
        />
        <BrandTypographyCard
          brand={draft}
          onChange={(changes) => updateBrand.mutate({ id: brand.id, changes })}
        />
        <BrandSettingsCard
          brand={draft}
          savedSourceText={brand.sourceText}
          onSourceDraftChange={setDraftSource}
          onCommit={(changes) => updateBrand.mutate({ id: brand.id, changes })}
        />
      </div>
    </div>
  );
}

function LoadingState() {
  return (
    <div className="flex animate-in flex-col gap-8 delay-300 duration-200 fill-mode-backwards fade-in lg:flex-row">
      <div className="flex flex-col gap-1 lg:-ml-2 lg:w-58">
        <Skeleton className="h-14 rounded-[10px]" />
        <Skeleton className="h-14 rounded-[10px]" />
        <Skeleton className="h-14 rounded-[10px]" />
      </div>
      <div className="grid flex-1 grid-cols-1 gap-4 md:grid-cols-12 md:grid-rows-[264px_184px_160px]">
        <Skeleton className="h-66 rounded-xl md:col-span-7" />
        <Skeleton className="h-116 rounded-xl md:col-span-5 md:row-span-2" />
        <Skeleton className="h-46 rounded-xl md:col-span-7" />
        <Skeleton className="h-40 rounded-xl md:col-span-7" />
        <Skeleton className="h-40 rounded-xl md:col-span-5" />
      </div>
    </div>
  );
}
