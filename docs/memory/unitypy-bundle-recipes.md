---
name: unitypy-bundle-recipes
description: 本庫 UnityPy 1.25 掃 bundle 的實用配方——externals/CAB 解析、shader blob
  keyword 表、-E 執行、glob 陷阱
metadata:
  node_type: memory
  type: reference
  originSessionId: sess_ece4853a-01fa-4123-8674-244192ee48ad
---

UnityPy 1.25（user site，`~/.local/lib/python3.14/site-packages`）掃 `~/JP_Bundles_Unzipped` 的實測配方：

- **執行**：UnityPy 只在 user site → `python3 -I` 會 ModuleNotFoundError；用 `python3 -E`（忽略環境變數、保留 site-packages），且永遠不在資料目錄內跑。
- **externals**：在 `env.file.files.values()` 的 **SerializedFile** 物件上（BundleFile 層的 externals 是 None）；`m_FileID-1` 索引 `sf.externals[fid-1].path` 的 `archive:/CAB-x/CAB-x` 最尾段＝CAB 名。`sf.objects` 是 **dict**（要 `.values()`）；某些 bundle 的 files 值不是 SerializedFile（要 isinstance 過濾）。
- **材質序列化**：Unity 2021 `m_SavedProperties.m_Colors/m_Floats/m_TexEnvs` 是 `[(first,second)]` tuple list（不是 dict）；vec4 屬性存 m_Colors。
- **shader 名反查**：shader map 要 glob `*shaders*.bundle`——DSFX shader 大宗在 **prologdepengroup-assets-_mx-shaders-_mxprolog-***（CAB-428091522b…），`assets-_mx-shaders-*` 只有 45 顆；`m_ParsedForm.m_Name` 是 shader 名。
- **shader blob keyword 表**：每個 program code 的 NUL 後接該變體的 keyword 名字串（單 pass keyword 家族；2-pass 的 tail 混雜要改用結構分類：`_ShadowBias`=shadow、`gl_InstanceID`=instanced、`SV_TARGET0 = vec4(0)`＝depth-only empty frag——**regex 要 `(?i)`**，大寫 SV_TARGET0 曾漏判）。default 變體傾向存最後。
- **scanner 教訓**：ARM64 LDR imm mask 要保留 imm12（0xFFFFFC00）；dict `|` 合併 flags 會讓 fragment 的 False 蓋掉 vertex 的 True（要逐鍵 OR）；排除 abort 死路徑：canary 檢查後 `b.ne` 的目標＋`bl` 到 PLT＝noreturn 殘渣。
- **有用 bundle 集合**：prefab＝`ui-uilobbyelement-_mxload-prefabs-*`（295 個，ParticleSystem typetree 全可讀，UVModule.startFrame/CustomDataModule 曲線都在）；材質另在 `assets-_mx-characters-*materials*`、`assets-_mx-npcs-*materials*`、`assets-_mx-effectsfreezed-material*`、`packages-com.unity.render-pipelines.universal-runtime-material*`（ParticlesUnlit/MXDefault 在此）。

可重跑腳本範例：`~/BA-Agent-Output7/scripts/`（o7_scan_materials.py／dump_custom_data.py／o7_tex_names.py）。相關：[[wo7-dsfx-families-delivery]]。
