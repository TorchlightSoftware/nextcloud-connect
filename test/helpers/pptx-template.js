// A minimal one-slide PPTX template built in memory, with an empty "Fill <field>"
// text box per field, drawn the way the canvas template draws them. Shared by the
// PPTX unit tests and the canvas end-to-end test.
import { zipSync, strToU8 } from 'fflate';

const escapeXml = (text) => text.replace(/&/g, '&amp;');

// An empty text box; `name` is the shape's full name, e.g. "Fill Beachhead".
export const shapeXml = (id, name, size) =>
  `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${escapeXml(name)}"></p:cNvPr><p:cNvSpPr txBox="1"/><p:nvPr></p:nvPr></p:nvSpPr>` +
  `<p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:pPr indent="0" marL="0"><a:buNone/></a:pPr>` +
  `<a:endParaRPr lang="en-US" sz="${size}" dirty="0"/></a:p></p:txBody></p:sp>`;

export const slideXml = (shapeNames) =>
  '<p:sld xmlns:a="a" xmlns:r="r" xmlns:p="p"><p:cSld><p:spTree>' +
  shapeNames.map((name, i) => shapeXml(i + 2, name, 800)).join('') +
  '</p:spTree></p:cSld></p:sld>';

export const relsXml =
  '<Relationships xmlns="rels"><Relationship Id="rId1" Type="layout" Target="../slideLayouts/slideLayout1.xml"/></Relationships>';

// A template package whose slide holds the given shapes.
export const templateOf = (shapeNames) =>
  zipSync({
    'ppt/slides/slide1.xml': strToU8(slideXml(shapeNames)),
    'ppt/slides/_rels/slide1.xml.rels': strToU8(relsXml),
    'ppt/presentation.xml': strToU8('<p:presentation/>'),
  });
