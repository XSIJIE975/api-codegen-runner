---
'api-codegen-runner': patch
---

修复 Apifox 模式下 `exportOptions` 等导出配置不生效的问题

配置里使用 Apifox 数据源时，`input.exportOptions`（如 `moduleId`、`oasVersion`、`branchId`，以及 `scope` 的目录 / 标签 / 接口过滤）和 `apiVersion` 此前会在配置校验后被丢弃，导致始终按默认的全量范围导出接口。现在这些配置会完整传给 Apifox，按配置的模块、分支和过滤范围生成代码。

- 配置校验会提前检查 `apiVersion`（`2024-03-28` / `2025-09-01`）和 `exportOptions` 的已知字段（如 `scope.type` 的取值、`moduleId` / `environmentIds` 的类型），写错时直接报错，不会等到生成时才发现；未识别的字段仍原样透传。
- `projectId` 同时支持非空字符串和正整数；`projectId`、`token` 不能再填空字符串。
- Apifox 配置校验失败时，错误提示会定位到具体字段（如 `input.exportOptions.scope.type`、`input.token: Field is required`），不再是笼统的类型提示。

补齐 `input` 各类数据源的支持：

- `input` 现在支持 `URL`、`Buffer`、`Readable` 流和 OpenAPI 文档对象（含 `openapi` / `swagger` / `paths`），此前仅支持字符串和 Apifox 配置对象。
- 未指定 `mode` 时按 `input` 形态自动识别：字符串、`URL`、`Buffer`、`Readable`、OpenAPI 文档对象使用 `openapi`，含 `projectId` 的对象使用 `apifox`；普通对象若既不是 Apifox 配置也不含 OpenAPI 文档字段会被校验拒绝。
