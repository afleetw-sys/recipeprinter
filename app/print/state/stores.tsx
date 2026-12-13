"use client";

/**
 * The print page's stores, held above the page so features read the one they
 * need instead of being handed it (A-3; docs/print-architecture.md).
 *
 * Effect order. A provider's own effects run AFTER every effect beneath it,
 * so the stores' effects cannot live here: the queue and project meta hydrate
 * from session storage in a mount effect and write their refs synchronously,
 * and the page's mount effects read those refs (an arriving import, a book
 * scaffold). On the page the stores' effects ran before the page's own. They
 * still do: `StoreLifecycles` is rendered as the FIRST child, and React runs
 * passive effects child-first and siblings in order, so its effects (the
 * import's recipe choice read, queue, print job, project meta, then the print
 * output, as the page ran them, then the book's standing A–Z sort, which the
 * page ran next) run before the page's. The output's are the only print listeners added at
 * mount, so moving them earlier changes no handler's turn. The two page
 * effects that used to come earlier (timers) touch none of these stores.
 *
 * Re-renders. Each store has its own context, and each context value keeps
 * its identity until one of its fields changes (`useStableObject`), so a
 * component that reads only project meta does not re-render for a queue
 * change. The page reads all of them, as it always has, so it renders exactly
 * as often as before.
 *
 * Book settings, the pending delete, the toast, BookSession (identity and save
 * state), the cookbook export and the page's UI state (open dialogs, the Add
 * dialog's purpose, where the deck moves next; app/print/state/uiState.ts)
 * have no effects that care about order (the toast's one effect starts its
 * own timer), so they are plain hooks here.
 * Sign-in stays in the page: its hook resolves the phone sign-in redirect in
 * an effect the page's sign-in follow-ups are ordered against.
 */
import { createContext, useContext, useRef, type Context, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { useQueueLifecycle, useQueueState, type useQueue } from "@/lib/queue";
import { useProjectMetaLifecycle, useProjectMetaState, type useProjectMeta } from "@/lib/project";
import { useToast } from "@/lib/useToast";
import { useBookSettings } from "@/app/print/state/bookSettings";
import { usePendingDelete } from "@/app/print/state/pendingDelete";
import { usePrintJobLifecycle, usePrintJobState, type usePrintJob } from "@/app/print/state/printJob";
import { useBookIdentity, useSaveState } from "@/app/print/state/bookSession";
import { useCookbookExport, usePrintOutputLifecycle, usePrintOutputState } from "@/app/print/state/output";
import { useAddDialogState, useDeckFocusState, usePageDialogsState } from "@/app/print/state/uiState";
import { useRecipeChoiceLifecycle, useRecipeChoiceState } from "@/app/print/state/recipeChoice";
import { useBookSortLifecycle, useBookSortState } from "@/app/print/state/bookSort";
import { useAddTarget } from "@/app/print/state/importLanding";
import { useChangeRecipeTipState, useChangeRecipeTipTarget, type ChangeRecipeTipStore } from "@/app/print/state/changeRecipeTip";
import { PromoCreditProvider } from "@/lib/promoCredit";

type Queue = ReturnType<typeof useQueue>;
type PrintJob = ReturnType<typeof usePrintJob>;
type ProjectMeta = ReturnType<typeof useProjectMeta>;
type BookSettings = ReturnType<typeof useBookSettings>;
type PendingDeleteStore = ReturnType<typeof usePendingDelete>;
type Toast = ReturnType<typeof useToast>;
type BookIdentity = ReturnType<typeof useBookIdentity>;
type SaveState = ReturnType<typeof useSaveState>;
type PrintOutput = ReturnType<typeof usePrintOutputState>[0];
type AddDialog = ReturnType<typeof useAddDialogState>;
type PageDialogs = ReturnType<typeof usePageDialogsState>;
type DeckFocus = ReturnType<typeof useDeckFocusState>;
type RecipeChoiceStore = ReturnType<typeof useRecipeChoiceState>[0];
type BookSort = ReturnType<typeof useBookSortState>[0];
type AddTarget = ReturnType<typeof useAddTarget>;
type CookbookExportStore = { cookbookExport: ReturnType<typeof useCookbookExport>[0]; dispatchExport: ReturnType<typeof useCookbookExport>[1] };

const QueueContext = createContext<Queue | null>(null);
const PrintJobContext = createContext<PrintJob | null>(null);
const ProjectMetaContext = createContext<ProjectMeta | null>(null);
const BookSettingsContext = createContext<BookSettings | null>(null);
const PendingDeleteContext = createContext<PendingDeleteStore | null>(null);
const ToastContext = createContext<Toast | null>(null);
const BookIdentityContext = createContext<BookIdentity | null>(null);
const SaveStateContext = createContext<SaveState | null>(null);
const PrintOutputContext = createContext<PrintOutput | null>(null);
const CookbookExportContext = createContext<CookbookExportStore | null>(null);
const AddDialogContext = createContext<AddDialog | null>(null);
const PageDialogsContext = createContext<PageDialogs | null>(null);
const DeckFocusContext = createContext<DeckFocus | null>(null);
const RecipeChoiceContext = createContext<RecipeChoiceStore | null>(null);
const BookSortContext = createContext<BookSort | null>(null);
const AddTargetContext = createContext<AddTarget | null>(null);
const ChangeRecipeTipContext = createContext<ChangeRecipeTipStore | null>(null);

function required<T>(value: T | null, name: string): T {
  if (value === null) throw new Error(`${name} is read outside PrintStoresProvider`);
  return value;
}

export const useQueueStore = () => required(useContext(QueueContext), "The queue");
export const usePrintJobStore = () => required(useContext(PrintJobContext), "The print job");
export const useProjectMetaStore = () => required(useContext(ProjectMetaContext), "Project meta");
export const useBookSettingsStore = () => required(useContext(BookSettingsContext), "Book settings");
export const usePendingDeleteStore = () => required(useContext(PendingDeleteContext), "The pending delete");
export const useToastStore = () => required(useContext(ToastContext), "The toast");
export const useBookIdentityStore = () => required(useContext(BookIdentityContext), "Book identity");
export const useSaveStateStore = () => required(useContext(SaveStateContext), "Save state");
export const usePrintOutputStore = () => required(useContext(PrintOutputContext), "The print output");
export const useCookbookExportStore = () => required(useContext(CookbookExportContext), "The cookbook export");
export const useAddDialogStore = () => required(useContext(AddDialogContext), "The Add dialog");
export const usePageDialogsStore = () => required(useContext(PageDialogsContext), "The page dialogs");
export const useDeckFocusStore = () => required(useContext(DeckFocusContext), "Deck focus");
export const useRecipeChoiceStore = () => required(useContext(RecipeChoiceContext), "The recipe choice");
export const useBookSortStore = () => required(useContext(BookSortContext), "The book sort");
export const useAddTargetStore = () => required(useContext(AddTargetContext), "The Add target");
export const useChangeRecipeTipStore = () => required(useContext(ChangeRecipeTipContext), "The Change recipe tip");
/** For the deck, which also renders outside these stores (tests, the harness). */
export const useChangeRecipeTipFor = () => useChangeRecipeTipTarget(ChangeRecipeTipContext);

/**
 * The same object as last render while every field is the same. The store
 * hooks build a fresh object each render; without this, any store changing
 * would hand every context a new value and wake all its readers.
 */
function useStableObject<T extends object>(next: T): T {
  const ref = useRef(next);
  const previous = ref.current as Record<string, unknown>;
  const keys = Object.keys(next);
  const same =
    keys.length === Object.keys(previous).length &&
    keys.every((key) => Object.is(previous[key], (next as Record<string, unknown>)[key]));
  if (!same) ref.current = next;
  return ref.current;
}

/** The stores' effects, ahead of the page's (see the note at the top). */
function StoreLifecycles({
  recipeChoice,
  queue,
  printJob,
  projectMeta,
  output,
  bookSort,
}: {
  recipeChoice: ReturnType<typeof useRecipeChoiceState>[1];
  queue: ReturnType<typeof useQueueState>[1];
  printJob: ReturnType<typeof usePrintJobState>[1];
  projectMeta: ReturnType<typeof useProjectMetaState>[1];
  output: ReturnType<typeof usePrintOutputState>[1];
  bookSort: ReturnType<typeof useBookSortState>[1];
}) {
  useRecipeChoiceLifecycle(recipeChoice);
  useQueueLifecycle(queue);
  usePrintJobLifecycle(printJob);
  useProjectMetaLifecycle(projectMeta);
  usePrintOutputLifecycle(output);
  useBookSortLifecycle(bookSort);
  return null;
}

export function PrintStoresProvider({ children }: { children: ReactNode }) {
  const params = useSearchParams();
  const bookSettings = useBookSettings(params);
  const [queue, queueLifecycle] = useQueueState();
  const [printJob, printJobLifecycle] = usePrintJobState(queue.items);
  const [projectMeta, projectMetaLifecycle] = useProjectMetaState();
  const pendingDelete = usePendingDelete({
    removeFromJob: printJob.removeFromJob,
    removeItem: (id) => queue.remove(id),
    deleteSection: projectMeta.deleteSection,
    setCover: projectMeta.setCover,
    setBackCover: projectMeta.setBackCover,
    setDedication: projectMeta.setDedication,
    setFrontMatter: projectMeta.setFrontMatter,
  });
  const toast = useToast();
  const identity = useBookIdentity();
  const saveState = useSaveState(params.get("project"));
  const [cookbookExport, dispatchExport] = useCookbookExport();
  const [output, outputLifecycle] = usePrintOutputState();
  const addDialog = useAddDialogState();
  const pageDialogs = usePageDialogsState();
  const deckFocus = useDeckFocusState();
  const [recipeChoice, setRecipeChoice] = useRecipeChoiceState();
  const [bookSort, bookSortLifecycle] = useBookSortState(projectMeta, printJob.items);
  const addTarget = useAddTarget();
  const changeRecipeTip = useChangeRecipeTipState();
  const values = {
    identity: useStableObject(identity),
    saveState: useStableObject(saveState),
    cookbookExport: useStableObject({ cookbookExport, dispatchExport }),
    output: useStableObject(output),
    bookSettings: useStableObject(bookSettings),
    queue: useStableObject(queue),
    printJob: useStableObject(printJob),
    projectMeta: useStableObject(projectMeta),
    pendingDelete: useStableObject(pendingDelete),
    toast: useStableObject(toast),
    addDialog: useStableObject(addDialog),
    pageDialogs: useStableObject(pageDialogs),
    deckFocus: useStableObject(deckFocus),
    recipeChoice: useStableObject(recipeChoice),
    bookSort: useStableObject(bookSort),
    addTarget: useStableObject(addTarget),
    changeRecipeTip: useStableObject(changeRecipeTip),
  };
  // One provider per store, nested in this order around the lifecycles and
  // the page. The order doesn't matter (no provider reads another); every
  // render builds the same tree, so nothing remounts.
  const lifecyclesAndPage = (
    <>
      <StoreLifecycles
        recipeChoice={setRecipeChoice}
        queue={queueLifecycle}
        printJob={printJobLifecycle}
        projectMeta={projectMetaLifecycle}
        output={outputLifecycle}
        bookSort={bookSortLifecycle}
      />
      {/* The promo line (lib/promoCredit.tsx), read by every card and measurer. */}
      <PromoCreditProvider
        on={bookSettings.promoCreditOffered && bookSettings.promoCreditSetting && !projectMeta.meta.cookbookMode}
      >
        {children}
      </PromoCreditProvider>
    </>
  );
  const layers = [
    provide(BookSettingsContext, values.bookSettings),
    provide(QueueContext, values.queue),
    provide(PrintJobContext, values.printJob),
    provide(ProjectMetaContext, values.projectMeta),
    provide(PendingDeleteContext, values.pendingDelete),
    provide(ToastContext, values.toast),
    provide(BookIdentityContext, values.identity),
    provide(SaveStateContext, values.saveState),
    provide(CookbookExportContext, values.cookbookExport),
    provide(PrintOutputContext, values.output),
    provide(AddDialogContext, values.addDialog),
    provide(PageDialogsContext, values.pageDialogs),
    provide(DeckFocusContext, values.deckFocus),
    provide(RecipeChoiceContext, values.recipeChoice),
    provide(BookSortContext, values.bookSort),
    provide(AddTargetContext, values.addTarget),
    provide(ChangeRecipeTipContext, values.changeRecipeTip),
  ];
  return <>{layers.reduceRight<ReactNode>((inner, wrap) => wrap(inner), lifecyclesAndPage)}</>;
}

/** Wraps `inner` in one store's provider. */
function provide<T>(Context: Context<T>, value: T) {
  return function ProvideStore(inner: ReactNode) {
    return <Context.Provider value={value}>{inner}</Context.Provider>;
  };
}
