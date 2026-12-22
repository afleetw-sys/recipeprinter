// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { BookUploadsProvider, ImagePicker } from "@/components/ImagePicker";

// ImagePicker checks the deck's mobile breakpoint on mount (`useIsMobileSheet`),
// which jsdom doesn't implement.
beforeAll(() => {
  window.matchMedia =
    window.matchMedia ||
    ((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }));
});

afterEach(cleanup);

// A picked file is stored as a blob URL; here it's a fixed address.
vi.mock("@/lib/photoStorage", async (original) => ({
  ...(await original<typeof import("@/lib/photoStorage")>()),
  storePickedPhotoFile: async () => "blob:new-photo",
}));

/**
 * The deck unmounts a page's ImagePicker when it scrolls out of the active
 * window and builds a fresh instance when it scrolls back in (see PrintDeck's
 * `isActive && renderActiveControls(...)`). `openSignal` lives in the parent
 * so it survives that teardown — which means a signal the parent never clears
 * looks, to a brand-new instance, exactly like a fresh "open me" request.
 */
function ParentWithSignal({ mounted, requestedTick }: { mounted: boolean; requestedTick: number }) {
  // Mirrors app/print/page.tsx's `photoDialog` state: a tick the parent sets
  // to open the picker, and `clearPhotoDialogSignal`-style consumption that
  // resets it back to nothing once acted on.
  const [consumedTick, setConsumedTick] = useState(0);
  const effectiveSignal = requestedTick > consumedTick ? requestedTick : undefined;
  if (!mounted) return null;
  return (
    <ImagePicker
      current={undefined}
      images={[]}
      onSelect={() => {}}
      openSignal={effectiveSignal}
      onOpenSignalConsumed={() => setConsumedTick(requestedTick)}
    />
  );
}

describe("ImagePicker openSignal", () => {
  it("does not reopen on remount once the signal has been consumed", () => {
    const { rerender } = render(<ParentWithSignal mounted={true} requestedTick={1} />);
    // The signal opens the dialog the first time.
    expect(screen.queryByText("Choose an image")).not.toBe(null);

    // Scroll away: the deck unmounts this page's picker entirely.
    rerender(<ParentWithSignal mounted={false} requestedTick={1} />);
    expect(screen.queryByText("Choose an image")).toBe(null);

    // Scroll back: a brand-new ImagePicker mounts. Without clearing the
    // signal on consumption, this remount would see the same stale tick and
    // reopen the dialog even though nobody clicked anything.
    rerender(<ParentWithSignal mounted={true} requestedTick={1} />);
    expect(screen.queryByText("Choose an image")).toBe(null);
  });

  it("still opens for a genuinely new signal", () => {
    const { rerender } = render(<ParentWithSignal mounted={true} requestedTick={1} />);
    expect(screen.queryByText("Choose an image")).not.toBe(null);
    rerender(<ParentWithSignal mounted={false} requestedTick={1} />);
    rerender(<ParentWithSignal mounted={true} requestedTick={2} />);
    expect(screen.queryByText("Choose an image")).not.toBe(null);
  });
});

/**
 * Every collage-capable slot now goes through the grid unconditionally (see
 * ImagePicker's own note on why there is no single-vs-multiple switch), but a
 * cover or chapter that hasn't been touched since that change can still carry
 * a photo the OLD way — `current`, not `gridImages`. It has to read as one
 * already-ticked tile, not as if the page had no photo at all.
 */
describe("ImagePicker grid selection", () => {
  it("shows a photo stored the old way (current) as already selected", () => {
    render(
      <ImagePicker
        current="a.jpg"
        images={["a.jpg", "b.jpg"]}
        onSelect={() => {}}
        gridImages={[]}
        onGridChange={() => {}}
        openSignal={1}
        onOpenSignalConsumed={() => {}}
      />,
    );
    const tile = screen.getByLabelText("Photo 1, on the page");
    expect(tile.getAttribute("aria-pressed")).toBe("true");
  });

  it("migrates it into gridImages, rather than duplicating it, on the next tap elsewhere", () => {
    const onGridChange = vi.fn();
    render(
      <ImagePicker
        current="a.jpg"
        images={["a.jpg", "b.jpg"]}
        onSelect={() => {}}
        gridImages={[]}
        onGridChange={onGridChange}
        openSignal={1}
        onOpenSignalConsumed={() => {}}
      />,
    );
    fireEvent.click(screen.getByLabelText("Add photo 2 to collage"));
    expect(onGridChange).toHaveBeenCalledWith(["a.jpg", "b.jpg"]);
  });

  it("tapping the already-selected legacy photo keeps it, as the page's only photo", () => {
    const onGridChange = vi.fn();
    render(
      <ImagePicker
        current="a.jpg"
        images={["a.jpg", "b.jpg"]}
        onSelect={() => {}}
        gridImages={[]}
        onGridChange={onGridChange}
        openSignal={1}
        onOpenSignalConsumed={() => {}}
      />,
    );
    fireEvent.click(screen.getByLabelText("Photo 1, on the page"));
    expect(onGridChange).not.toHaveBeenCalled();
  });
});

/**
 * A recipe card's None / In card switch only says whether the card shows its
 * photo. With no photo there is nothing to show or hide, so the switch is not
 * offered at all. A cookbook page keeps its placements without a photo: they
 * decide the page layout before a photo is found.
 */
describe("ImagePicker placement without a photo", () => {
  const options = [
    { id: "none", label: "None" },
    { id: "card", label: "In card" },
  ];
  for (const placement of ["none", "card"]) {
    it(`a card with no photo offers no placement (placement ${placement})`, () => {
      render(
        <ImagePicker
          current={undefined}
          images={[]}
          onSelect={() => {}}
          placement={placement}
          placementOptions={options}
          placementBelow
          onPlacementChange={() => {}}
          openSignal={1}
        />,
      );
      expect(screen.queryByRole("group")).toBe(null);
    });
  }

  it("a card with a photo, and a cookbook page without one, still offer it", () => {
    const { unmount } = render(
      <ImagePicker
        current="https://example.com/a.jpg"
        images={["https://example.com/a.jpg"]}
        onSelect={() => {}}
        placement="card"
        placementOptions={options}
        placementBelow
        onPlacementChange={() => {}}
        openSignal={1}
      />,
    );
    expect(screen.queryByRole("group")).not.toBe(null);
    unmount();
    render(
      <ImagePicker
        current={undefined}
        images={[]}
        onSelect={() => {}}
        placement="none"
        placementOptions={options}
        onPlacementChange={() => {}}
        openSignal={1}
      />,
    );
    expect(screen.queryByRole("group")).not.toBe(null);
  });
});

/**
 * A photo the cook uploaded is never taken away by picking it again (Amelia,
 * 2026-12-03). It only had a tile while it was selected, so tapping it in a
 * cover's or chapter's picker took it off the page AND out of the picker. The
 * book keeps every upload (`BookUploadsProvider`), and each collage picker
 * offers them whether or not they are on the page. (A recipe has one photo:
 * Replace swaps it, and the old one is not kept.)
 */
describe("ImagePicker keeps the cook's uploads", () => {
  function Book() {
    const [uploads, setUploads] = useState<string[]>([]);
    const [gridImages, setGridImages] = useState<string[]>(["upload.jpg"]);
    return (
      <BookUploadsProvider photos={uploads} onAdd={(urls) => setUploads((prev) => [...prev, ...urls])}>
        <ImagePicker
          images={["recipe.jpg"]}
          onSelect={() => {}}
          gridImages={gridImages}
          onGridChange={setGridImages}
          openSignal={1}
          onOpenSignalConsumed={() => {}}
        />
      </BookUploadsProvider>
    );
  }
  const tile = (url: string) =>
    Array.from(document.querySelectorAll<HTMLButtonElement>(".image-picker__photo")).find(
      (button) => button.querySelector("img")?.getAttribute("src") === url,
    );

  it("an uploaded photo stays offered, and on the page, when it is picked again", () => {
    // A collage (cover, chapter): tapping the one photo on the page keeps it.
    render(<Book />);
    fireEvent.click(tile("upload.jpg")!);
    expect(tile("upload.jpg")?.getAttribute("aria-pressed")).toBe("true");
    // Taken out of a collage that has another photo, its tile stays to put back.
    fireEvent.click(tile("recipe.jpg")!);
    fireEvent.click(tile("upload.jpg")!);
    expect(tile("upload.jpg")).toBeDefined();
    expect(tile("upload.jpg")?.getAttribute("aria-pressed")).toBe("false");
  });
});

/**
 * A picker whose page needs a plan to take a photo (a cookbook cover without
 * Studio) asks before the file chooser opens, not after a photo is picked
 * (Amelia, 2026-12-16: "you shouldn't even be able to add it"). Covers every
 * way a photo comes in: the Upload tile, the empty-state box and a dropped file.
 */
describe("ImagePicker asks before a photo is added", () => {
  function openPicker(props: { allowAdd: () => boolean; gridImages?: string[]; images?: string[] }) {
    const onGridChange = vi.fn();
    render(
      <ImagePicker
        current={undefined}
        images={props.images ?? []}
        gridImages={props.gridImages ?? []}
        onSelect={() => {}}
        onGridChange={onGridChange}
        openSignal={1}
        allowAdd={props.allowAdd}
      />,
    );
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    return { input, onGridChange };
  }

  for (const shape of [
    { name: "the Upload tile", images: ["https://example.com/a.jpg"] },
    { name: "the empty-state box", images: [] as string[] },
  ]) {
    it(`refused: ${shape.name} never opens the file chooser`, () => {
      const allowAdd = vi.fn(() => false);
      const { input } = openPicker({ allowAdd, images: shape.images });
      const opened = fireEvent.click(input);
      expect(allowAdd).toHaveBeenCalledTimes(1);
      // `fireEvent` returns false when the default (the chooser) was prevented.
      expect(opened).toBe(false);
    });
  }

  it("allowed: the file chooser opens as before", () => {
    const allowAdd = vi.fn(() => true);
    const { input } = openPicker({ allowAdd, images: ["https://example.com/a.jpg"] });
    expect(fireEvent.click(input)).toBe(true);
    expect(allowAdd).toHaveBeenCalledTimes(1);
  });

  it("refused: a dropped file is not added", () => {
    const allowAdd = vi.fn(() => false);
    const { onGridChange } = openPicker({ allowAdd });
    const file = new File(["x"], "a.jpg", { type: "image/jpeg" });
    const drop = new Event("drop", { bubbles: true, cancelable: true }) as Event & { dataTransfer: unknown };
    drop.dataTransfer = { types: ["Files"], files: [file] };
    window.dispatchEvent(drop);
    expect(allowAdd).toHaveBeenCalled();
    expect(onGridChange).not.toHaveBeenCalled();
  });
});

/**
 * A new photo opens in Edit photo wherever its page can crop it, not only on
 * a recipe (Amelia, 2026-12-18: "when you add a photo for a cover or whatever
 * in a cookbook, it should open the edit/crop that it does for add recipes").
 * A page whose Look is "your own image" (a cover, the dedication, the back
 * cover, an added page) crops its picture like any other, but its picker
 * finished the upload without offering the crop, because Edit photo followed
 * the recipe picker's placement row rather than the crop itself.
 */
describe("ImagePicker opens Edit photo for a new photo on every page that crops", () => {
  const crop = (url: string) => ({ aspect: 0.77, value: { focusX: 50, focusY: 50, zoom: 1 }, onChange: () => {}, url });

  function Single({ recipe }: { recipe: boolean }) {
    const [current, setCurrent] = useState<string | undefined>(undefined);
    return (
      <ImagePicker
        current={current}
        images={[]}
        onSelect={setCurrent}
        crop={current ? crop(current) : undefined}
        {...(recipe
          ? { placement: "page", placementOptions: [{ id: "page", label: "In page" }], onPlacementChange: () => {} }
          : {})}
        openSignal={1}
      />
    );
  }
  function Collage() {
    const [grid, setGrid] = useState<string[]>([]);
    return (
      <ImagePicker
        current={undefined}
        images={[]}
        gridImages={grid}
        onSelect={() => {}}
        onGridChange={setGrid}
        gridCrop={(url) => crop(url)}
        openSignal={1}
      />
    );
  }

  it("a page with no crop finishes the pick and closes, as before", async () => {
    function NoCrop() {
      const [current, setCurrent] = useState<string | undefined>(undefined);
      return <ImagePicker title="Choose an image" current={current} images={[]} onSelect={setCurrent} openSignal={1} />;
    }
    render(<NoCrop />);
    expect(screen.getByRole("dialog")).toBeTruthy();
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    fireEvent.change(input, { target: { files: [new File(["x"], "photo.jpg", { type: "image/jpeg" })] } });
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  for (const [name, picker] of [
    ["a recipe's photo", <Single key="r" recipe />],
    ["a page that is the cook's own image", <Single key="p" recipe={false} />],
    ["a cover's collage", <Collage key="c" />],
  ] as const) {
    it(name, async () => {
      render(picker);
      const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
      fireEvent.change(input, { target: { files: [new File(["x"], "photo.jpg", { type: "image/jpeg" })] } });
      expect(await screen.findByRole("dialog", { name: "Edit photo" })).toBeTruthy();
    });
  }
});

/**
 * A photo that is on the page opens Edit photo when it is clicked in the
 * dialog, in every picker that can crop it (Amelia, 2026-12-19: "if they
 * click the image we should take them into edit photo"). A collage's only
 * photo used to do nothing, a single photo closed the dialog, and a recipe's
 * photo was not a button at all. A photo not on the page still goes on it.
 */
describe("ImagePicker: clicking the page's own photo opens Edit photo", () => {
  const crop = (url: string) => ({ aspect: 0.77, value: { focusX: 50, focusY: 50, zoom: 1 }, onChange: () => {}, url });

  function Single({ recipe }: { recipe: boolean }) {
    const [current, setCurrent] = useState<string | undefined>("a.jpg");
    return (
      <ImagePicker
        current={current}
        images={["a.jpg", "b.jpg"]}
        onSelect={setCurrent}
        crop={current ? crop(current) : undefined}
        {...(recipe
          ? { placement: "page", placementOptions: [{ id: "page", label: "In page" }], onPlacementChange: () => {} }
          : {})}
        openSignal={1}
      />
    );
  }
  function Collage({ start }: { start: string[] }) {
    const [grid, setGrid] = useState<string[]>(start);
    return (
      <ImagePicker
        current={undefined}
        images={["a.jpg", "b.jpg", "c.jpg"]}
        gridImages={grid}
        onSelect={() => {}}
        onGridChange={setGrid}
        gridCrop={(url) => crop(url)}
        openSignal={1}
      />
    );
  }
  const imageOf = (src: string) =>
    [...document.querySelectorAll<HTMLImageElement>(".image-picker img")].find((img) => img.getAttribute("src") === src)!;

  for (const [name, picker] of [
    ["a recipe's photo", <Single key="r" recipe />],
    ["a page's single photo", <Single key="p" recipe={false} />],
    ["a collage's only photo", <Collage key="c1" start={["a.jpg"]} />],
    ["one photo of a collage", <Collage key="c2" start={["a.jpg", "b.jpg"]} />],
  ] as const) {
    it(name, () => {
      render(picker);
      fireEvent.click(imageOf("a.jpg"));
      const editor = screen.getByRole("dialog", { name: "Edit photo" });
      expect(editor.querySelector('img[src="a.jpg"]')).toBeTruthy();
    });
  }

  it("a photo not on the page goes on it rather than opening Edit photo", () => {
    render(<Collage start={["a.jpg"]} />);
    fireEvent.click(imageOf("b.jpg"));
    expect(screen.queryByRole("dialog", { name: "Edit photo" })).toBeNull();
    expect(screen.getByLabelText("Remove photo 2 from collage")).toBeTruthy();
  });

  it("a collage photo still comes off, from its own button", () => {
    render(<Collage start={["a.jpg", "b.jpg"]} />);
    fireEvent.click(screen.getByLabelText("Remove photo 2 from collage"));
    expect(screen.queryByLabelText("Remove photo 2 from collage")).toBeNull();
    expect(screen.queryByRole("dialog", { name: "Edit photo" })).toBeNull();
  });
});

describe("ImagePicker: a pencil on each photo it can edit, and Back from Edit photo", () => {
  const crop = (url: string) => ({ aspect: 0.77, value: { focusX: 50, focusY: 50, zoom: 1 }, onChange: () => {}, url });
  const layoutChange = vi.fn();
  const gridChange = vi.fn();

  function Collage({ start }: { start: string[] }) {
    const [grid, setGrid] = useState<string[]>(start);
    return (
      <ImagePicker
        title="Front cover photo"
        current={undefined}
        images={["a.jpg", "b.jpg", "c.jpg"]}
        gridImages={grid}
        onSelect={() => {}}
        onGridChange={(urls) => {
          gridChange(urls);
          setGrid(urls);
        }}
        gridCrop={(url) => crop(url)}
        layoutChoice={{
          label: "Photo layout",
          value: "inset",
          options: [
            { id: "none", label: "None" },
            { id: "inset", label: "In page" },
          ],
          onChange: layoutChange,
        }}
        openSignal={1}
      />
    );
  }
  function Single({ recipe }: { recipe: boolean }) {
    const [current, setCurrent] = useState<string | undefined>("a.jpg");
    return (
      <ImagePicker
        title="Chapter photo"
        current={current}
        images={["a.jpg", "b.jpg"]}
        onSelect={setCurrent}
        crop={current ? crop(current) : undefined}
        {...(recipe
          ? { placement: "page", placementOptions: [{ id: "page", label: "In page" }], onPlacementChange: () => {} }
          : {})}
        openSignal={1}
      />
    );
  }
  const tileOf = (src: string) =>
    [...document.querySelectorAll<HTMLImageElement>(".image-picker img")].find((img) => img.getAttribute("src") === src)!
      .closest("button")!;
  const pencilOn = (src: string) => tileOf(src).querySelector(".image-picker__pencil");

  it("every photo on the page shows a pencil, and a photo not on it shows none", () => {
    render(<Collage start={["a.jpg", "b.jpg"]} />);
    expect(pencilOn("a.jpg")).toBeTruthy();
    expect(pencilOn("b.jpg")).toBeTruthy();
    expect(pencilOn("c.jpg")).toBeNull();
    // Pressing the pencil opens that photo in Edit photo.
    fireEvent.click(pencilOn("b.jpg")!);
    expect(screen.getByRole("dialog", { name: "Edit photo" }).querySelector('img[src="b.jpg"]')).toBeTruthy();
  });

  for (const [name, picker, selected] of [
    ["a collage", <Collage key="c" start={["a.jpg", "b.jpg"]} />, "2 photos selected"],
    ["a page's single photo", <Single key="s" recipe={false} />, null],
    ["a recipe's photo", <Single key="r" recipe />, null],
  ] as const) {
    it(`Back returns to the picker with its photos and layout as they were: ${name}`, () => {
      gridChange.mockClear();
      layoutChange.mockClear();
      render(picker);
      fireEvent.click(tileOf("a.jpg"));
      expect(screen.getByRole("dialog", { name: "Edit photo" })).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Back" }));
      // The picker again, not closed and not still editing.
      expect(screen.queryByRole("dialog", { name: "Edit photo" })).toBeNull();
      expect(screen.getByRole("dialog")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
      expect(tileOf("a.jpg")).toBeTruthy();
      if (selected) {
        expect(screen.getByText(selected)).toBeTruthy();
        expect(screen.getByRole("button", { name: "In page" }).getAttribute("aria-pressed")).toBe("true");
      }
      expect(gridChange).not.toHaveBeenCalled();
      expect(layoutChange).not.toHaveBeenCalled();
    });
  }
});
