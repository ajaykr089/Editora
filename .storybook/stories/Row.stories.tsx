import React from 'react';
import { Col, Row } from '@editora/ui-react';

export default {
  title: 'UI/Row',
  component: Row,
  subcomponents: { Col }
};

const cell: React.CSSProperties = {
  padding: 12,
  borderRadius: 8,
  background: 'var(--ui-color-surface-alt, #f1f5f9)',
  color: 'var(--ui-color-text, #0f172a)',
  border: '1px solid var(--ui-color-border, #cbd5e1)'
};

export const Playground = (args: React.ComponentProps<typeof Row>) => (
  <Row {...args}>
    <Col span={4} style={cell}>span 4</Col>
    <Col span={8} style={cell}>span 8</Col>
    <Col style={cell}>fill</Col>
    <Col style={cell}>fill</Col>
    <Col style={cell}>fill</Col>
  </Row>
);
Playground.args = { gap: 'md', columns: 12 };

export const Responsive = () => (
  <Row gap={{ initial: 'sm', md: 'lg' }}>
    <Col md={8} style={cell}>Main: full width on phones, 8 of 12 from md</Col>
    <Col md={4} style={cell}>Sidebar: full width on phones, 4 of 12 from md</Col>
    <Col span={6} lg={3} style={cell}>6, then 3 from lg</Col>
    <Col span={6} lg={3} style={cell}>6, then 3 from lg</Col>
    <Col span={6} lg={3} style={cell}>6, then 3 from lg</Col>
    <Col span={6} lg={3} style={cell}>6, then 3 from lg</Col>
  </Row>
);

export const CardGrid = () => (
  <Row cols={{ initial: 1, sm: 2, lg: 4 }} gap="md">
    {Array.from({ length: 8 }, (_, index) => (
      <div key={index} style={cell}>Card {index + 1}</div>
    ))}
  </Row>
);

export const OffsetOrderAlign = () => (
  <Row gap="md" align="center" style={{ minHeight: 120 }}>
    <Col span={6} offset={3} style={cell}>Centred: span 6, offset 3</Col>
    <Col span="auto" order="last" style={cell}>Last in order</Col>
    <Col span="auto" offset="auto" align="end" style={cell}>Pushed to the end, aligned to the bottom</Col>
  </Row>
);

export const Nested = () => (
  <Row gap="md">
    <Col md={8} style={cell}>
      Outer 8
      <Row gap="xs" style={{ marginTop: 8 }}>
        <Col style={cell}>Inner</Col>
        <Col style={cell}>Inner</Col>
      </Row>
    </Col>
    <Col md={4} style={cell}>Outer 4</Col>
  </Row>
);
