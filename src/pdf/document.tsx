import {
  Document,
  Font,
  Page,
  StyleSheet,
  Text,
  View,
} from "@react-pdf/renderer";
import type { ReactElement } from "react";

import type {
  PrintableBlock,
  PrintableWorksheet,
} from "@/pdf/print-model";

const pdfRegularUrl = new URL("../../node_modules/pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf", import.meta.url);
const pdfBoldUrl = new URL("../../node_modules/pdfjs-dist/standard_fonts/LiberationSans-Bold.ttf", import.meta.url);

function fontSource(url: URL) {
  return url.protocol === "file:" ? decodeURIComponent(url.pathname) : url.toString();
}

Font.register({
  family: "SamePage PDF",
  fonts: [
    { src: fontSource(pdfRegularUrl), fontWeight: 400 },
    { src: fontSource(pdfBoldUrl), fontWeight: 700 },
  ],
});

const styles = StyleSheet.create({
  page: {
    color: "#14213d",
    fontFamily: "SamePage PDF",
  },
  header: {
    borderBottomColor: "#9ca8ad",
    borderBottomWidth: 1,
    marginBottom: 14,
    paddingBottom: 8,
  },
  studentName: {
    fontFamily: "SamePage PDF",
    fontWeight: 700,
    marginBottom: 4,
  },
  worksheetTitle: {
    fontFamily: "SamePage PDF",
    fontWeight: 700,
    fontSize: 18,
  },
  block: {
    marginBottom: 12,
  },
  heading: {
    fontFamily: "SamePage PDF",
    fontWeight: 700,
    marginBottom: 4,
    marginTop: 2,
  },
  passageTitle: {
    fontFamily: "SamePage PDF",
    fontWeight: 700,
    marginBottom: 4,
  },
  directionsLabel: {
    fontFamily: "SamePage PDF",
    fontWeight: 700,
    marginBottom: 3,
  },
  step: {
    flexDirection: "row",
    marginBottom: 3,
  },
  stepNumber: {
    fontFamily: "SamePage PDF",
    fontWeight: 700,
    width: 24,
  },
  stepText: {
    flex: 1,
  },
  questionRow: {
    flexDirection: "row",
  },
  questionNumber: {
    fontFamily: "SamePage PDF",
    fontWeight: 700,
    width: 28,
  },
  questionBody: {
    flex: 1,
  },
  choiceRow: {
    alignItems: "flex-start",
    flexDirection: "row",
    marginTop: 7,
  },
  checkbox: {
    borderColor: "#14213d",
    borderWidth: 1.2,
    height: 11,
    marginRight: 8,
    marginTop: 2,
    width: 11,
  },
  choiceText: {
    flex: 1,
  },
  starter: {
    backgroundColor: "#eef6f4",
    borderLeftColor: "#0b6b6f",
    borderLeftWidth: 3,
    marginTop: 9,
    padding: 7,
  },
  starterLabel: {
    fontFamily: "SamePage PDF",
    fontWeight: 700,
  },
  answerLine: {
    borderBottomColor: "#77848b",
    borderBottomWidth: 0.7,
  },
  wordBank: {
    borderColor: "#9ca8ad",
    borderRadius: 3,
    borderWidth: 1,
    padding: 9,
  },
  wordBankTitle: {
    fontFamily: "SamePage PDF",
    fontWeight: 700,
    marginBottom: 5,
  },
});

function Heading({
  block,
  fontSizePt,
}: {
  block: Extract<PrintableBlock, { kind: "heading" }>;
  fontSizePt: number;
}) {
  const multiplier =
    block.level === 1 ? 1.3 : block.level === 2 ? 1.16 : 1.05;
  return (
    <View style={styles.block} wrap={false}>
      <Text style={[styles.heading, { fontSize: fontSizePt * multiplier }]}>
        {block.text}
      </Text>
    </View>
  );
}

function PrintableBlockView({
  block,
  lineHeight,
  fontSizePt,
}: {
  block: PrintableBlock;
  lineHeight: number;
  fontSizePt: number;
}) {
  switch (block.kind) {
    case "heading":
      return <Heading block={block} fontSizePt={fontSizePt} />;
    case "passage":
      return (
        <View style={styles.block}>
          {block.title ? (
            <Text style={styles.passageTitle}>{block.title}</Text>
          ) : null}
          <Text>{block.text}</Text>
        </View>
      );
    case "directions":
      return (
        <View style={styles.block}>
          <Text style={styles.directionsLabel}>Directions</Text>
          {block.steps.length === 0 ? <Text>{block.text}</Text> : null}
          {block.steps.map((step, index) => (
            <View key={`${index}-${step}`} style={styles.step} wrap={false}>
              <View style={styles.checkbox} />
              <Text style={styles.stepText}>{step}</Text>
            </View>
          ))}
        </View>
      );
    case "question":
      return (
        <View style={[styles.block, styles.questionRow]}>
          <Text style={styles.questionNumber}>{block.number}.</Text>
          <View style={styles.questionBody}>
            <Text>{block.prompt}</Text>
            {block.choices.map((choice, index) => (
              <View key={`${index}-${choice}`} style={styles.choiceRow}>
                <View style={styles.checkbox} />
                <Text style={styles.choiceText}>{choice}</Text>
              </View>
            ))}
            {block.starter ? (
              <View style={styles.starter}>
                <Text>
                  <Text style={styles.starterLabel}>Start here: </Text>
                  {block.starter}
                </Text>
              </View>
            ) : null}
            {Array.from({ length: block.answerSpaceLines }, (_, index) => (
              <View
                key={index}
                style={[
                  styles.answerLine,
                  { height: fontSizePt * lineHeight },
                ]}
              />
            ))}
          </View>
        </View>
      );
    case "wordBank":
      return (
        <View style={[styles.block, styles.wordBank]} wrap={false}>
          <Text style={styles.wordBankTitle}>{block.title}</Text>
          <Text>{block.words.join("  •  ")}</Text>
        </View>
      );
  }
}

function WorksheetPage({
  item,
  pageIndex,
}: {
  item: PrintableWorksheet;
  pageIndex: number;
}) {
  const { layout } = item;

  return (
    <Page
      size="LETTER"
      style={[
        styles.page,
        {
          fontSize: layout.fontSizePt,
          lineHeight: layout.lineHeight,
          padding: layout.pageMarginPt,
        },
      ]}
      wrap
    >
      <View style={styles.header} fixed={layout.mode === "standard"}>
        <Text style={styles.studentName}>{item.studentName}</Text>
        <Text
          style={[
            styles.worksheetTitle,
            layout.mode === "enlarged" ? { fontSize: 20 } : {},
          ]}
        >
          {item.title}
        </Text>
      </View>
      {item.pages[pageIndex].blocks.map((block, blockIndex) => (
        <PrintableBlockView
          // Print blocks intentionally have no source IDs; order is stable.
          key={`${block.kind}-${blockIndex}`}
          block={block}
          lineHeight={layout.lineHeight}
          fontSizePt={layout.fontSizePt}
        />
      ))}
    </Page>
  );
}

export function WorksheetPdfDocument({
  items,
}: {
  items: PrintableWorksheet[];
}) {
  return (
    <Document creator="SamePage" producer="SamePage">
      {items.flatMap((item, itemIndex) =>
        item.pages.map((_, pageIndex) => (
          <WorksheetPage
            key={`${itemIndex}-${pageIndex}`}
            item={item}
            pageIndex={pageIndex}
          />
        )),
      )}
    </Document>
  );
}

export function createWorksheetPdfElement(
  items: PrintableWorksheet[],
): ReactElement {
  return <WorksheetPdfDocument items={items} />;
}
