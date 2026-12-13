// Tests for PPTX fill: values land in their named shapes, in the template's
// style, escaped, one paragraph per line; one shape can carry a hyperlink; the
// rest of the package is untouched. Uses a small template built in memory.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unzipSync, strFromU8 } from 'fflate';
import { fillNamesOf, fillSlide, fillPptx, templateFields } from '../lib/pptx.js';
import { shapeXml, relsXml as rels, templateOf } from './helpers/pptx-template.js';

const slide =
  '<p:sld xmlns:a="a" xmlns:r="r" xmlns:p="p"><p:cSld><p:spTree>' +
  shapeXml(4, 'Fill PRODUCT', 1000) +
  shapeXml(5, 'Label Beachhead', 800) +
  shapeXml(6, 'Fill Beachhead', 800) +
  shapeXml(7, 'Fill Estimated R&D Expenses', 800) +
  '</p:spTree></p:cSld></p:sld>';

const template = templateOf(['Fill PRODUCT', 'Label Beachhead', 'Fill Beachhead', 'Fill Estimated R&D Expenses']);

const textOf = (xml, name) => {
  const at = xml.indexOf(`name="${name}"`);
  return xml.slice(at, xml.indexOf('</p:sp>', at));
};

test("a template's fields are its Fill shapes, unescaped", () => {
  assert.deepEqual(fillNamesOf(slide), ['PRODUCT', 'Beachhead', 'Estimated R&D Expenses']);
  assert.deepEqual(templateFields(template), ['PRODUCT', 'Beachhead', 'Estimated R&D Expenses']);
});

test('a value fills its own shape in the template font size, and no other', () => {
  const xml = fillSlide(slide, { Beachhead: 'HVAC firms' });
  assert.match(textOf(xml, 'Fill Beachhead'), /<a:rPr lang="en-US" sz="800" dirty="0"><\/a:rPr><a:t>HVAC firms<\/a:t>/);
  assert.equal(textOf(xml, 'Label Beachhead'), textOf(slide, 'Label Beachhead'));
  assert.equal(textOf(xml, 'Fill PRODUCT'), textOf(slide, 'Fill PRODUCT'));
});

test('each line of a value is its own paragraph, keeping the template paragraph style', () => {
  const filled = textOf(fillSlide(slide, { Beachhead: 'one\ntwo' }), 'Fill Beachhead');
  assert.equal(filled.match(/<a:p><a:pPr indent="0" marL="0"><a:buNone\/><\/a:pPr><a:r>/g).length, 2);
});

test('text is XML-escaped, and a field name with & finds its shape', () => {
  const xml = fillSlide(slide, { 'Estimated R&D Expenses': 'R&D < $5k' });
  assert.match(textOf(xml, 'Fill Estimated R&amp;D Expenses'), /<a:t>R&amp;D &lt; \$5k<\/a:t>/);
});

test('dollar signs in a value are written literally', () => {
  const xml = fillSlide(slide, { Beachhead: 'costs $$ and $& more' });
  assert.match(textOf(xml, 'Fill Beachhead'), /<a:t>costs \$\$ and \$&amp; more<\/a:t>/);
});

test('a value for a field the template lacks is refused', () => {
  assert.throws(() => fillSlide(slide, { Beachead: 'typo' }), /no "Fill Beachead" shape/);
});

test('the link field carries a hyperlink, and the slide relationships gain its target', () => {
  const parts = unzipSync(
    fillPptx(template, { PRODUCT: 'Bookkeeping', Beachhead: 'HVAC' }, { field: 'PRODUCT', url: 'https://nc.example/card?a=1&b=2' })
  );
  const xml = strFromU8(parts['ppt/slides/slide1.xml']);
  assert.match(textOf(xml, 'Fill PRODUCT'), /<a:hlinkClick r:id="rIdFillLink"\/><\/a:rPr><a:t>Bookkeeping<\/a:t>/);
  assert.doesNotMatch(textOf(xml, 'Fill Beachhead'), /hlinkClick/);
  assert.match(
    strFromU8(parts['ppt/slides/_rels/slide1.xml.rels']),
    /<Relationship Id="rIdFillLink" Type="[^"]*\/hyperlink" Target="https:\/\/nc\.example\/card\?a=1&amp;b=2" TargetMode="External"\/><\/Relationships>$/
  );
});

test('without a link, the relationships and every other part are untouched', () => {
  const parts = unzipSync(fillPptx(template, { Beachhead: 'HVAC' }));
  assert.equal(strFromU8(parts['ppt/slides/_rels/slide1.xml.rels']), rels);
  assert.equal(strFromU8(parts['ppt/presentation.xml']), '<p:presentation/>');
});
