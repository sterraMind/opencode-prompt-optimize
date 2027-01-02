# prompt-optimizer-settings Specification

## Purpose

用一份数据驱动的设置定义管理提示词优化器的全部用户设置：键名、类型、默认值、取值范围、插件选项名和本地化的标题与说明。Desktop 设置页和服务端插件选项都从这同一份定义生成。

## Requirements

### Requirement: Single settings schema

插件 SHALL 在一处（`gui/src/settings-schema.ts`）定义全部用户设置及其默认值，并且每个默认值 SHALL 等于引入这份定义之前插件使用的数值，唯一例外是 `sessionContextMessages`，它的默认值为 6。

#### Scenario: Defaults match the former constants

- **WHEN** 既没有存储值也没有插件选项
- **THEN** `contextMaxChars` 为 8000，`contextMaxFileKb` 为 32，`contextDocDirectories` 为 `["doc", "docs"]`，`contextExcludedKeywords` 包含原来八个正则对应的关键字，`contextEnabled` 与 `contextIncludeMentions` 为 true，`requestTimeoutSeconds` 为 120

#### Scenario: Resolution order

- **WHEN** 同一个键同时出现在插件选项和 Desktop 存储值里
- **THEN** 存储值生效，与 1.1.0 的行为一致

#### Scenario: Out-of-range value

- **WHEN** 某个数值设置低于最小值或高于最大值
- **THEN** 解析结果被截到对应的边界

#### Scenario: Legacy names

- **WHEN** 存储值里写的是 `mode` 而不是 `modelMode`，或者插件选项里写的是 `model` 而不是 `customModel`
- **THEN** 该值按新的键名读取

### Requirement: Settings page generated from the schema

Desktop 设置页 SHALL 按设置定义逐行渲染，分成模型、项目上下文、会话上下文和请求四组，标题和说明跟随界面语言，并且 SHALL 把修改保存到插件的 Store 值。

#### Scenario: Change a number setting

- **WHEN** 用户拖动请求超时的滑块并松开
- **THEN** 新数值被保存，下一次优化使用新的超时时间

#### Scenario: Edit a list setting

- **WHEN** 用户在文档目录的输入框里输入一段用逗号分隔的目录名
- **THEN** 保存的是去掉首尾空白、去掉空项之后的字符串数组

#### Scenario: Language change

- **WHEN** 界面语言切换
- **THEN** 设置页用新的文案重新注册，并显示已保存的数值

### Requirement: Server options follow the schema

服务端插件（`/optimize` 命令，Web 与 TUI）SHALL 使用设置定义里的选项名和默认值，从 `opencode.json` 的插件选项读取配置。

#### Scenario: Option overrides a default

- **WHEN** `opencode.json` 把本插件的 `contextMaxChars` 设为 20000
- **THEN** `/optimize` 最多收集 20000 个字符的项目上下文

#### Scenario: No options

- **WHEN** 插件注册时没有带任何选项
- **THEN** `/optimize` 的行为与 1.1.0 一致，只有会话上下文这项新需求除外
