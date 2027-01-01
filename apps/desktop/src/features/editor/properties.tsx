import { useTranslation } from "react-i18next";

import type { ChartContent, Dataset, Piece, Project } from "@mora/core";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@mora/ui/components/tabs";

import { ChartTab } from "./chart-tab";
import { type EditorSearch, editorTabs } from "./editor-search";
import { NotesTab } from "./notes-tab";
import type { TabProps } from "./panel-parts";
import { columnsFor } from "./preview";
import { StyleTab } from "./style-tab";
import { TextTab } from "./text-tab";
import type { Editor } from "./use-editor";
import type { Previews } from "./use-previews";

/** Edits the selected chart, next to the canvas. */
export function Properties({
  editor,
  piece,
  content,
  project,
  dataset,
  previews,
  tab,
  onTabChange,
}: {
  editor: Editor;
  piece: Piece;
  content: ChartContent;
  project: Project;
  dataset: Dataset | undefined;
  previews: Previews;
  tab: NonNullable<EditorSearch["tab"]>;
  onTabChange: (tab: EditorSearch["tab"]) => void;
}) {
  const { t } = useTranslation();
  const columns = columnsFor(previews.engine, project, dataset);
  const { revision } = editor.view;
  const composed =
    previews.drawings[editor.pieces.findIndex(({ id }) => id === piece.id)]
      ?.composed;
  const props: TabProps = {
    content,
    onEdit: (changes) => editor.edit(piece, tab, changes),
  };
  return (
    <aside
      aria-label={t("editor.properties")}
      className="w-76 shrink-0 overflow-y-auto border-l bg-background p-4"
    >
      <Tabs
        value={tab}
        onValueChange={(next) =>
          onTabChange(editorTabs.find((name) => name === next))
        }
        className="gap-6"
      >
        <TabsList className="h-9! w-full">
          {editorTabs.map((name) => (
            <TabsTrigger key={name} value={name} className="text-[13px]">
              {t(`editor.tabs.${name}`)}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="chart">
          <ChartTab
            key={revision}
            {...props}
            columns={columns}
            theme={previews.theme}
          />
        </TabsContent>
        <TabsContent value="text">
          <TextTab key={revision} {...props} />
        </TabsContent>
        <TabsContent value="notes">
          <NotesTab
            {...props}
            revision={revision}
            columns={columns}
            composed={composed}
          />
        </TabsContent>
        <TabsContent value="style">
          <StyleTab key={revision} {...props} theme={previews.theme} />
        </TabsContent>
      </Tabs>
    </aside>
  );
}
