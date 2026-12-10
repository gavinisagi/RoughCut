# presenter-canvas Specification

## Purpose

规定桌面剪辑中的Place a circular presenter in a selected interval，明确用户在工作区内启动操作、查看结果及恢复编辑时应当观察到的行为，并为后续桌面回归验证提供验收依据。

## Requirements

### Requirement: Place a circular presenter in a selected interval
系统 SHALL 使用画布直接编辑选区中的人像取景、背景及圆窗位置。

#### Scenario: Reopen presenter framing on an existing background clip
- **WHEN** the author selects Edit main-track overlay on a background interval
- **THEN** the original framing canvas opens on the main-track source with its current crop. The author can redraw, move or resize the crop. Confirm updates the same interval and returns to composite placement. Cancel preserves the saved framing.

#### Scenario: Arrange the presenter across selected background clips
- **WHEN** the author toggles background clips with Command/Ctrl-click or selects a contiguous range with Shift-click
- **THEN** the lane highlights the selection and shows its count. The author can move and resize the main-track overlay on the composite preview and confirm once.
- **THEN** the selected intervals receive the same normalized overlay position and size while retaining their own crop, background framing and timing. Cancel discards the draft, and one undo restores all affected placements.

#### Scenario: Match only the size of selected overlays
- **WHEN** the author sets the main overlay size using the percentage slider and confirms with position matching off
- **THEN** every selected overlay uses that size and retains its own position and crop. The author may enable position matching to apply both together.

#### Scenario: Add an image behind a presenter
- **WHEN** 作者选择口播的一段时间，圈定脸部，再选择背景图并将圆窗拖到左上方
- **THEN** 保存后仅该段使用指定背景和左上方圆窗，预览和导出使用相同取景

#### Scenario: Use a different placement for a second clip
- **WHEN** 作者在另一段添加视频背景并移动或缩放圆窗
- **THEN** 第一段保持原构图，各自保留口播音频，重开可继续调整

#### Scenario: Restore previous layouts
- **WHEN** 打开只有全局圆窗参数的已有编排
- **THEN** 各段继承原构图，新编辑只作用于选中的片段

#### Scenario: Play the saved composition from the main screen
- **WHEN** 作者保存编排返回主页面，在已有剪点之后定位，再点击蓝色播放键或按空格
- **THEN** 主播放器从对应成片时刻播放渲染后的音画，选区显示背景与人像圆窗，选区外显示口播，源时间线和字幕保持同步
- **AND** 预览正在生成时显示等待状态并在生成后兑现播放请求；取消播放或切换素材时丢弃过期请求。只有显式播放原片或试听剪点时使用源画面
