// PPTX fill — write values into a one-slide PPTX template whose text boxes are
// named "Fill <field>", as the Disciplined Entrepreneurship canvas template is.
//
// A PPTX is a zip of XML parts; only the slide and its relationships change.
// Each value replaces its shape's empty paragraph with one paragraph per line,
// keeping the paragraph and font size the template set. One shape may carry a
// hyperlink (a canvas links to its Deck card). Pure: bytes in, bytes out.
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate';

const SLIDE = 'ppt/slides/slide1.xml';
const SLIDE_RELS = 'ppt/slides/_rels/slide1.xml.rels';
const LINK_REL_ID = 'rIdFillLink';
const HYPERLINK_TYPE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink';
const FILL_PREFIX = 'Fill ';

const escapeXml = (text) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const unescapeXml = (text) =>
  text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

// The field names a slide offers: its "Fill <field>" shapes, unescaped.
export const fillNamesOf = (slideXml) =>
  [...slideXml.matchAll(/<p:cNvPr [^>]*name="Fill ([^"]*)"/g)].map((m) => unescapeXml(m[1]));

// The span of one named shape, <p:sp>…</p:sp>, in the slide XML.
const shapeSpan = (slideXml, field) => {
  const at = slideXml.indexOf(`name="${escapeXml(FILL_PREFIX + field)}"`);
  if (at < 0) throw new Error(`the template has no "${FILL_PREFIX}${field}" shape`);
  const start = slideXml.lastIndexOf('<p:sp>', at);
  const end = slideXml.indexOf('</p:sp>', at) + '</p:sp>'.length;
  return { start, end };
};

// One run of text in the template's style, linked when the shape carries the link.
const runXml = (line, size, linked) =>
  `<a:r><a:rPr lang="en-US" sz="${size}" dirty="0">${linked ? `<a:hlinkClick r:id="${LINK_REL_ID}"/>` : ''}</a:rPr>` +
  `<a:t>${escapeXml(line)}</a:t></a:r>`;

// A shape with its text replaced: one paragraph per line of the value.
const fillShape = (shapeXml, value, linked) => {
  const paragraphs = shapeXml.match(/<a:p>[\s\S]*<\/a:p>/)[0];
  const pPr = paragraphs.match(/<a:pPr[^>]*\/>|<a:pPr[^>]*>[\s\S]*?<\/a:pPr>/)?.[0] ?? '';
  const size = paragraphs.match(/<a:endParaRPr [^>]*sz="(\d+)"/)?.[1] ?? '800';
  const filled = String(value)
    .split('\n')
    .map((line) => `<a:p>${pPr}${runXml(line, size, linked)}</a:p>`)
    .join('');
  return shapeXml.replace(paragraphs, () => filled);
};

// The slide XML with every value written into its shape.
export const fillSlide = (slideXml, values, linkField) =>
  Object.entries(values).reduce((xml, [field, value]) => {
    const { start, end } = shapeSpan(xml, field);
    return xml.slice(0, start) + fillShape(xml.slice(start, end), value, field === linkField) + xml.slice(end);
  }, slideXml);

// The slide's relationships with the hyperlink added.
export const addLinkRel = (relsXml, url) =>
  relsXml.replace(
    '</Relationships>',
    () => `<Relationship Id="${LINK_REL_ID}" Type="${HYPERLINK_TYPE}" Target="${escapeXml(url)}" TargetMode="External"/></Relationships>`
  );

// A filled copy of the template. `link`, when given, is { field, url }: the
// field whose text becomes a hyperlink to url.
export const fillPptx = (templateBytes, values, link) => {
  const parts = unzipSync(templateBytes);
  parts[SLIDE] = strToU8(fillSlide(strFromU8(parts[SLIDE]), values, link?.field));
  if (link) parts[SLIDE_RELS] = strToU8(addLinkRel(strFromU8(parts[SLIDE_RELS]), link.url));
  return zipSync(parts);
};

// The field names of a PPTX template.
export const templateFields = (templateBytes) => fillNamesOf(strFromU8(unzipSync(templateBytes)[SLIDE]));
