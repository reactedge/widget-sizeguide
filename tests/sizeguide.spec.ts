import {expect, test, type Locator} from "@playwright/test";
import clothing from "../public/default.json" with {type: "json"};

const footwear = {
    data: {
        productType: "Walking boots",
        title: "Trail boot sizing",
        description: "Compare both feet and choose the larger measurement.",
        countries: [
            {code: "GB", name: "United Kingdom"},
            {code: "US", name: "United States"},
            {code: "EU", name: "European Union"},
        ],
        defaultCountry: "US",
        sizes: [
            {id: "short", label: "Short", labels: {GB: "6", US: "7", EU: "40"}},
            {id: "long", label: "Long", labels: {GB: "9", US: "10", EU: "43"}},
        ],
        measurements: [
            {id: "length", label: "Foot length", values: {short: 25.4, long: 27.9}, unit: "cm"},
            {id: "width", label: "Foot width", values: {short: 3.5, long: 4}, unit: "in"},
        ],
        instructions: [
            {title: "Length", text: "Measure from the heel to the longest toe."},
            {title: "Width", text: "Measure across the widest part of the foot."},
        ],
        diagram: {src: "https://shop.example.test/foot.svg", alt: "Foot length from heel to longest toe"},
    },
    settings: {colour: "#234567", accentColour: "#b45229", defaultUnit: "in"},
};

let widget: Locator;
let open: Locator;
let dialog: Locator;
let country: Locator;
let toggle: Locator;
let table: Locator;

test.beforeEach(async ({page}) => {
    await page.route("**/default.json*", route => route.fulfill({json: footwear}));
    await page.route(footwear.data.diagram.src, route => route.fulfill({
        contentType: "image/svg+xml",
        body: `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="240">
            <ellipse cx="70" cy="120" rx="40" ry="100" fill="#eee"/>
            <path d="M130 20v200M120 20h20M120 220h20" stroke="#234567" stroke-width="3"/>
        </svg>`,
    }));
    await page.goto("/?reactedge_debug=eager");
    widget = page.locator("sizeguide-widget").first();
    open = widget.getByRole("button", {name: "Size guide", exact: true});
    await expect(open).toBeVisible();
    dialog = widget.getByRole("dialog");
    country = dialog.getByRole("combobox", {name: "Country or region"});
    toggle = dialog.getByRole("switch");
    table = dialog.getByRole("table");
});

function values(label: string) {
    return table.getByRole("row").filter({
        has: table.page().getByRole("rowheader", {name: label, exact: true}),
    }).getByRole("cell");
}

test("Allow shoppers to open and close the size guide without leaving the product page.", async ({page}) => {
    const productUrl = page.url();
    await expect(dialog).toBeHidden();
    await open.click();
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute("open", "");
    await expect(page).toHaveURL(productUrl);
    await dialog.getByRole("button", {name: "Close size guide"}).click();
    await expect(dialog).toBeHidden();
    await expect(open).toBeVisible();
    await expect(page).toHaveURL(productUrl);
});

test.describe("Open size guide", () => {
    test.beforeEach(async () => {
        await open.click();
        await expect(dialog).toBeVisible();
    });

    test("Display the product type and title using the title colour defined in the contract.", async () => {
        const product = dialog.getByText(footwear.data.productType, {exact: true});
        const title = dialog.getByRole("heading", {name: footwear.data.title});
        await expect(product).toBeVisible();
        await expect(title).toBeVisible();
        await expect(title).toHaveCSS("color", "rgb(35, 69, 103)");
        await expect(product).toHaveCSS("color", "rgb(35, 69, 103)");
    });

    test("Display the size guide introduction when provided in the contract.", async () => {
        await expect(dialog.getByText(footwear.data.description, {exact: true})).toBeVisible();
    });

    test("Allow integrators to define product-specific sizes and measurements through the contract.", async ({page}) => {
        await expect(table.getByRole("columnheader")).toHaveText(["Size", "Short", "Long"]);
        await expect(values("Foot width (in)")).toHaveText(["3.5", "4"]);
        await page.route("**/default.json*", route => route.fulfill({json: clothing}));
        await page.reload();
        await open.click();
        await expect(table.getByRole("columnheader")).toHaveText(["Size", ...clothing.data.sizes.map(size => size.label)]);
        await expect(values("Bust (cm)")).toHaveText(["78", "81", "86", "91.5", "96.5", "101.5", "106.5"]);
        await expect(values("Inside leg (cm)")).toHaveText(["72.5", "74", "76", "77", "77.5", "79", "79.5"]);
    });

    test("Allow integrators to define equivalent size labels for each supported country.", async () => {
        for (const {code, name} of footwear.data.countries) {
            await country.selectOption(code);
            const labels = footwear.data.sizes.map(size => size.labels[code as keyof typeof size.labels]);
            await expect(values(name + " size")).toHaveText(labels);
        }
    });

    test("Display the size guide for the default country defined in the contract.", async () => {
        await expect(country).toHaveValue(footwear.data.defaultCountry);
        await expect(values("United States size")).toHaveText(["7", "10"]);
    });

    test("Allow shoppers to select a country from those defined in the contract.", async () => {
        await expect(country.getByRole("option")).toHaveText(footwear.data.countries.map(item => item.name));
        for (const {code, name} of footwear.data.countries) {
            await country.selectOption({label: name});
            await expect(country).toHaveValue(code);
        }
    });

    test("Update the displayed size equivalents according to the selected country.", async () => {
        await expect(values("United States size")).toHaveText(["7", "10"]);
        await country.selectOption("EU");
        await expect(values("European Union size")).toHaveText(["40", "43"]);
        await expect(values("United States size")).toHaveCount(0);
        await expect(values("Foot width (in)")).toHaveText(["3.5", "4"]);
    });

    test("Display measurements using the default unit defined in the contract.", async () => {
        await expect(toggle).toBeChecked();
        await expect(values("Foot length (in)")).toHaveText(["10", "11"]);
        await expect(values("Foot width (in)")).toHaveText(["3.5", "4"]);
    });

    test("Allow shoppers to switch between centimetres and inches and automatically convert the displayed measurements.", async () => {
        await toggle.click();
        await expect(toggle).not.toBeChecked();
        await expect(values("Foot length (cm)")).toHaveText(["25.4", "27.9"]);
        await expect(values("Foot width (cm)")).toHaveText(["8.9", "10.2"]);
        await toggle.click();
        await expect(toggle).toBeChecked();
        await expect(values("Foot length (in)")).toHaveText(["10", "11"]);
        await expect(values("Foot width (in)")).toHaveText(["3.5", "4"]);
    });

    test("Display measurement instructions when provided in the contract.", async () => {
        for (const {title, text} of footwear.data.instructions) {
            await expect(dialog.getByRole("heading", {name: title, exact: true})).toBeVisible();
            await expect(dialog.getByText(text, {exact: true})).toBeVisible();
        }
    });

    test("Display an illustrative measurement diagram with its alternative text when provided in the contract.", async () => {
        const {src, alt} = footwear.data.diagram;
        const diagram = dialog.getByRole("img", {name: alt});
        await diagram.scrollIntoViewIfNeeded();
        await expect(diagram).toBeVisible();
        await expect(diagram).toHaveAttribute("src", src);
        await expect(diagram).toHaveAttribute("alt", alt);
        await expect.poll(() => diagram.evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    });

    test("Apply the accent colour defined in the contract to the relevant interactive controls.", async () => {
        await expect(toggle).toHaveCSS("background-color", "rgb(180, 82, 41)");
        await dialog.getByRole("button", {name: "Close size guide"}).click();
        await expect(open).toHaveCSS("background-color", "rgb(180, 82, 41)");
    });
});
