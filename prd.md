---

# 智能八音盒 (Smart Ambient Music Box) - Hybrid MVP 版 PRD

**文档版本:** V1.2 - 架构、算法升级与规范化
**核心策略:** 采用 Android 原生前台服务兜底硬件采集与后台保活，采用 Web (WebView) 承载核心算法逻辑、多 Agent 协同调度与可视化呈现，打造端到端的环境音乐生成闭环。

---

## 一、 架构与系统边界定义 (Architecture Boundaries)

系统采用高内聚、低耦合的三层架构，确保底层稳定性的同时，赋予云端脑力和表现层最大的灵活性：

* **原生底座层 (Native OS - 感知与执行):** 负责系统级权限管控、前台服务（Foreground Service）保活、高频物理传感器数据采集，以及基于 ExoPlayer 的音频硬解码与平滑过渡。
* **消息总线层 (Event Bus JSBridge - 中枢神经):** 基于标准化 JSON 协议，承担 Native 与 Web 的双向全双工通信，并作为 Web 内部多 Agent 状态广播的 Pub/Sub 枢纽。
* **核心调度与展现层 (Web Brain - 决策与呈现):** 内嵌 **Math Agent**（环境张量测算与概率平滑）与 **Music Agent**（云模型调度与 Prompt 组装），并承载极客仪表盘（Dashboard）的实时渲染。

---

## 二、 核心功能模块详述

### 模块一：原生底座 (Android Native 层)

**1. 权限与生命周期管理**

* **权限静默申请:** 首次冷启动时，按需申请 `ACCESS_FINE_LOCATION` (定位)、`RECORD_AUDIO` (麦克风)、`ACTIVITY_RECOGNITION` (运动)。
* **硬核保活机制:** 启动 Foreground Service，挂载常驻系统通知（文案：“*智能八音盒正在感知环境…*”），确保宿主进程及 WebView 在息屏或后台状态下免受 Doze 模式与 LMk (Low Memory Killer) 误杀。

**2. 传感器探针采集规则**
在后台高频采集物理数据，并进行边缘侧初级滤波：

* **运动 (Motion):** 监听陀螺仪和加速度计，计算 2 秒内加速度标准差，映射为 `0.0` (绝对静止) 到 `1.0` (剧烈运动) 的归一化浮点数。
* **分贝 (Decibel):** 调用 AudioRecord，每 500ms 采样一次 RMS 值并转换为 dB，应用**滑动平均滤波 (Moving Average Filter)** 消除瞬态毛刺。
* **节流推流 (Throttling):** 数据聚合为 JSON，以 1Hz (1次/秒) 的固定频率向 Web 端推流。

**3. 音频渲染引擎 (ExoPlayer 双轨交火)**

* **痛点规避:** 弃用 Web Audio API，彻底阻断息屏导致的 JS 定时器降频与音频卡顿问题。
* **接口设计:** 底层维持 Player A 与 Player B 双实例。向 Web 侧暴露 `crossfade(url, duration_ms)` 接口，底层通过动态音量曲线交叉衰减实现无缝切歌。

### 模块二：通信与协作协议 (Agent Interaction Protocol)

**1. 感官数据同步 (Native -> Web Bus)**

```json
{
  "msg_id": "evt_1717000000_001",
  "topic": "sensor_stream",
  "timestamp": 1717000000,
  "payload": {
    "motion_index": 0.15,
    "decibel_level": 65,
    "weather": "rainy"
  }
}

```

**2. 音频控制指令 (Web Bus -> Native)**

```json
{
  "topic": "audio_control",
  "command": "crossfade",
  "payload": {
    "stream_url": "https://api.cloud-music.com/stream/xxxx.mp3",
    "fade_duration_ms": 2000
  }
}

```

### 模块三：核心测算引擎 (Math Agent)

Math Agent 承担“世界翻译官”的角色，负责将离散的物理世界噪点收敛为稳定的音乐特征空间。

**1. 状态向量归一化**
接收总线数据，构建当前时刻的环境状态列向量 $S$（各维度数值均归一化至 `[0, 1]`，离散天气采用预设数值映射）：


$$S=\begin{bmatrix}s_{motion}\\s_{decibel}\\s_{weather}\end{bmatrix}$$

**2. 特征映射矩阵算式**
引入场景权重矩阵 $W_{3 \times 3}$ 和偏置向量 $B$，通过激活函数 $\sigma$（推荐使用 Sigmoid）推导音乐特征向量 $V_{music}$（包含 Energy, Valence, BPM）：


$$V_{music}=\sigma(W\cdot S+B)$$

**3. 联合概率平滑策略 (防震荡机制)**
为防止用户突发动作（如设备掉落、短暂高音）导致频繁切歌，摒弃刚性阈值，引入概率平滑模型。设 $S_t$ 为当前状态，$S_{t-1}$ 为历史状态，计算边缘概率和联合概率：


$$P(S_t\cap S_{t-1})=P(S_t|S_{t-1})\cdot P(S_{t-1})$$


**触发判定:** 当且仅当联合概率分布证明环境发生**持续且显著的非噪声转移**时，才向 Music Agent 广播重新生成的指令，以此构建系统的容错“护城河”。

### 模块四：生成与调度系统 (Music Agent)

**1. Prompt 动态组装**
订阅 Math Agent 的 $V_{music}$ 输出，将其转化为结构化 Prompt 提交给大模型 API。

* *逻辑示例:* 若 $V_{music}[Energy]<0.3$ 且 $S[weather]==\text{"rainy"}$，则输出 $\rightarrow$ `{"bpm": 60, "style": "lo-fi ambient", "instrument": "piano", "fx": "rain", "mood": "melancholic"}`

**2. 多 Agent 降级与兜底策略 (Fallback Matrix)**

| 异常流场景 | 触发条件 | 多 Agent 协同应对策略 | Native 响应 |
| --- | --- | --- | --- |
| **API 服务不可用** | 云端请求超时或返回 HTTP 50X | Music Agent 通知 Math Agent 暂停测算，降级为离线接管模式 | 循环播放内置本地白噪音 / 治愈系环境音 |
| **生流延迟过高** | 模型推理至返回首包耗时 > 3s | Music Agent 触发 `transition_audio` 信号 | 播放预存的风铃/潮汐音效掩盖等待时间的空白 |
| **传感器失联** | Web 超过 5 秒未收到 `sensor_stream` | Math Agent 推断设备处于“休眠/异常态”，输出默认基准向量 $V_{default}$ | 尝试重置监听进程，若连续 3 次失败则静默 |

### 模块五：交互设计与极客仪表盘 (Dashboard IxD)

极客面板不仅是研发调试工具，更是向用户展现“黑盒计算价值”的核心 UI 载体。

* **UI 框架:** Vue 3 / React 响应式架构。
* **全局状态机 (State Machine):** 界面头部需高亮指示当前系统所处阶段：`Sensing` (感知中) $\rightarrow$ `Computing` (推导中) $\rightarrow$ `Generating` (云端生音中) $\rightarrow$ `Playing` (渲染中)。
* **数据可视化三段式布局:**
* **左侧 (感知拓扑):** 基于 Canvas 实时渲染动能波形图与分贝柱状图（带有缓动动画）。
* **中置 (推导白盒):** 动态可视化矩阵 $W\cdot S$ 的点乘过程，实时展示数学等式与特征向量 $V_{music}$ 的演变。
* **右侧 (总线日志 Console):** 终端 (Terminal) 风格，打印 Agent 通信流，展示端到端真实轨迹：
```text
[BUS] MathAgent: Joint probability shift detected. New Context generated.
[BUS] MusicAgent: Assembling prompt for Cloud API...
[API] Response streaming... 200 OK.
[BUS] Native: Executing crossfade(2000ms).

```





---

## 三、 执行里程碑 (Milestones)

* **Sprint 1: 管线打通与核心算法验证 (Pipeline & Math)**
* 构建 Android 壳工程与 JSBridge 双向通道。
* Web 端采用 Mock 数据源驱动 Math Agent。
* **交付物:** 矩阵运算与概率平滑机制逻辑跑通，Dashboard 能够正确打印日志与映射出的 Prompt。


* **Sprint 2: 硬件联调与状态机流转 (Sensor & IxD)**
* 接入真实 Android 传感器数据。
* 重点测试 Native 前台服务在长时间息屏状态下的数据泵 (Data Pump) 稳定性。
* **交付物:** Dashboard 动效与四种系统状态顺滑流转，无卡顿。


* **Sprint 3: 生态闭环与渲染兜底 (Multi-Agent Render)**
* 打通云端生成大模型 API。
* 压测 Music Agent 降级策略（模拟断网、弱网、高延迟）。
* **交付物:** 完成从物理环境突变 $\rightarrow$ 矩阵重算 $\rightarrow$ 云端生成 $\rightarrow$ Native 双轨平滑切歌的 100% 链路贯通。