(() => {
  "use strict";

  const NS = "ginzzzu-stickers";
  const I18N_ROOT = "GINZZU_STICKERS.STICKERS";
  const SETTINGS = {
    journalId: "stickerJournalId",
    templateJournalId: "stickerTemplateJournalId",
    baseWidth: "stickerBaseWidth",
    canvasSize: "canvasStickerSize",
    canvasScale: "canvasStickerScale",
    defaultUiMode: "stickerDefaultUiMode",
    visible: "stickersVisible",
    autoShowOnSceneChange: "autoShowStickersOnSceneChange",
    layoutByWorld: "stickerLayoutByWorld",
    lastColor: "stickerLastColor",
    tokenConnectorsVisible: "tokenConnectorsVisible",
    tokenConnectorDefaultMode: "tokenConnectorDefaultMode",
    tokenConnectorWidth: "tokenConnectorWidth",
    tokenConnectorOpacity: "tokenConnectorOpacity",
    tokenConnectorEndpoint: "tokenConnectorEndpoint"
  };
  const JOURNAL_FLAG = "stickerJournal";
  const ORGANIZATION_MODES = new Set(["none", "single", "labels"]);
  const REDISTRIBUTION_MODES = new Set(["preserve", "all"]);
  const SWITCH_MODES = new Set(["new", "move"]);

  function t(key) {
    const full = `${I18N_ROOT}.${key}`;
    const value = game.i18n.localize(full);
    return value === full ? full : value;
  }

  function getOrganization(journal) {
    const source = journal?.getFlag?.(NS, JOURNAL_FLAG)?.organization;
    return source && typeof source === "object" ? source : {};
  }

  function getOrganizationMode(journal) {
    const value = getOrganization(journal).mode;
    return ORGANIZATION_MODES.has(value) ? value : "single";
  }

  class StickerJournalSettings extends FormApplication {
    static get defaultOptions() {
      return foundry.utils.mergeObject(super.defaultOptions, {
        id: "ginzzzu-stickers-journal-settings",
        title: t("JOURNAL_SETTINGS.TITLE"),
        template: "modules/ginzzzu-stickers/templates/journal-settings.hbs",
        width: 620,
        height: "auto",
        closeOnSubmit: true
      });
    }

    getData() {
      const selectedId = game.settings.get(NS, SETTINGS.journalId) || "";
      const selectedJournal = game.journal?.get(selectedId) || null;
      const selectedOrganizationMode = getOrganizationMode(selectedJournal);
      const journals = [...(game.journal || [])]
        .sort((a, b) => String(a.name).localeCompare(String(b.name), game.i18n.lang))
        .map(journal => ({
          id: journal.id,
          name: journal.name,
          selected: journal.id === selectedId,
          organizationMode: getOrganizationMode(journal)
        }));

      return {
        journals,
        selectedId,
        hasJournals: journals.length > 0,
        currentName: selectedJournal?.name || t("JOURNAL_SETTINGS.NOT_SELECTED"),
        organizationModes: [
          {
            value: "none",
            label: t("JOURNAL_SETTINGS.ORGANIZATION.MODE_NONE"),
            selected: selectedOrganizationMode === "none"
          },
          {
            value: "single",
            label: t("JOURNAL_SETTINGS.ORGANIZATION.MODE_SINGLE"),
            selected: selectedOrganizationMode === "single"
          },
          {
            value: "labels",
            label: t("JOURNAL_SETTINGS.ORGANIZATION.MODE_LABELS"),
            selected: selectedOrganizationMode === "labels"
          }
        ],
        redistributionModes: [
          {
            value: "preserve",
            label: t("JOURNAL_SETTINGS.ORGANIZATION.EXISTING_PRESERVE"),
            selected: true
          },
          {
            value: "all",
            label: t("JOURNAL_SETTINGS.ORGANIZATION.EXISTING_ALL"),
            selected: false
          }
        ],
        switchModes: [
          {
            value: "new",
            label: t("JOURNAL_SETTINGS.SWITCH.NEW_ONLY"),
            selected: true
          },
          {
            value: "move",
            label: t("JOURNAL_SETTINGS.SWITCH.MOVE"),
            selected: false
          }
        ]
      };
    }

    activateListeners(html) {
      super.activateListeners(html);

      html.find('[name="journalId"]').on("change", event => {
        const id = String(event.currentTarget.value || "").trim();
        const journal = game.journal?.get(id) || null;
        html.find('[name="organizationMode"]').val(getOrganizationMode(journal));
        html.find('[name="redistribution"]').val("preserve");
        html.find('[name="switchMode"]').val("new");
      });

      html.find('[data-action="create"]').on("click", async event => {
        event.preventDefault();
        const api = globalThis.GinzzzuStickers;
        if (!api?.createJournal) {
          ui.notifications.error(t("JOURNAL_SETTINGS.NOT_READY"));
          return;
        }
        try {
          const journal = await api.createJournal();
          ui.notifications.info(game.i18n.format(`${I18N_ROOT}.JOURNAL_SETTINGS.CREATED`, { name: journal.name }));
          this.render(true);
        } catch (error) {
          console.error("Ginzzzu's Stickers | Journal creation failed", error);
          ui.notifications.error(t("JOURNAL_SETTINGS.CREATE_FAILED"));
        }
      });

      html.find('[data-action="open"]').on("click", event => {
        event.preventDefault();
        const id = html.find('[name="journalId"]').val();
        const journal = game.journal?.get(id);
        if (journal) journal.sheet?.render(true);
      });
    }

    async _updateObject(_event, formData) {
      const journalId = String(formData.journalId || "").trim();
      if (!journalId) {
        ui.notifications.warn(t("JOURNAL_SETTINGS.SELECT_REQUIRED"));
        throw new Error("A sticker journal must be selected.");
      }

      const journal = game.journal?.get(journalId);
      if (!journal) {
        ui.notifications.error(t("JOURNAL_SETTINGS.NOT_FOUND"));
        throw new Error(`Journal ${journalId} was not found.`);
      }

      const api = globalThis.GinzzzuStickers;
      if (!api?.activateJournal) {
        ui.notifications.error(t("JOURNAL_SETTINGS.NOT_READY"));
        throw new Error("GinzzzuStickers API is not ready.");
      }

      const organizationMode = ORGANIZATION_MODES.has(formData.organizationMode)
        ? formData.organizationMode
        : "single";
      const organizationCategoryId = null;
      const redistribution = REDISTRIBUTION_MODES.has(formData.redistribution)
        ? formData.redistribution
        : "preserve";
      const switchMode = SWITCH_MODES.has(formData.switchMode)
        ? formData.switchMode
        : "new";

      const previousJournalId = game.settings.get(NS, SETTINGS.journalId) || "";
      const previousJournal = previousJournalId ? game.journal?.get(previousJournalId) : null;
      let transferred = 0;
      if (
        switchMode === "move"
        && previousJournal
        && previousJournal.id !== journal.id
      ) {
        if (!api.transferJournalStickers) {
          ui.notifications.error(t("JOURNAL_SETTINGS.NOT_READY"));
          throw new Error("Sticker journal transfer API is not ready.");
        }
        const transferResult = await api.transferJournalStickers(previousJournal, journal);
        transferred = Number(transferResult?.moved || 0);
      }

      await api.activateJournal(journal, {
        organizationMode,
        organizationCategoryId,
        redistribution: "preserve"
      });

      const effectiveRedistribution = transferred > 0 ? "all" : redistribution;
      const result = await api.configureJournalOrganization(journal, {
        mode: organizationMode,
        categoryId: organizationCategoryId,
        redistribution: effectiveRedistribution
      });

      await api.refresh?.();
      journal.sheet?.render?.(true);
      ui.journal?.render?.(true);

      ui.notifications.info(game.i18n.format(
        `${I18N_ROOT}.JOURNAL_SETTINGS.ORGANIZATION.RESULT`,
        {
          name: journal.name,
          stickers: Number(result?.stickerPages || 0),
          moved: Number(result?.moved || 0),
          sectionsCreated: Number(result?.sectionsCreated || 0),
          sectionsRemoved: Number(result?.sectionsRemoved || 0),
          categoriesRemoved: Number(result?.categoriesRemoved || 0),
          transferred
        }
      ));
    }
  }

  Hooks.once("init", () => {
    game.settings.register(NS, SETTINGS.journalId, {
      name: `${I18N_ROOT}.JOURNAL_SETTINGS.SETTING_NAME`,
      hint: `${I18N_ROOT}.JOURNAL_SETTINGS.SETTING_HINT`,
      scope: "world",
      config: false,
      type: String,
      default: ""
    });

    game.settings.register(NS, SETTINGS.templateJournalId, {
      scope: "world",
      config: false,
      type: String,
      default: ""
    });

    game.settings.register(NS, SETTINGS.baseWidth, {
      name: `${I18N_ROOT}.SETTINGS.BASE_WIDTH.NAME`,
      hint: `${I18N_ROOT}.SETTINGS.BASE_WIDTH.HINT`,
      scope: "world",
      config: true,
      type: Number,
      default: 220,
      range: { min: 220, max: 720, step: 10 }
    });

    game.settings.register(NS, SETTINGS.canvasSize, {
      name: `${I18N_ROOT}.SETTINGS.CANVAS_SIZE.NAME`,
      hint: `${I18N_ROOT}.SETTINGS.CANVAS_SIZE.HINT`,
      scope: "world",
      config: true,
      type: String,
      choices: {
        compact: t("SETTINGS.CANVAS_SIZE.COMPACT"),
        normal: t("SETTINGS.CANVAS_SIZE.NORMAL"),
        large: t("SETTINGS.CANVAS_SIZE.LARGE")
      },
      default: "normal",
      onChange: () => globalThis.GinzzzuStickers?.refreshCanvasPlacement?.()
    });

    game.settings.register(NS, SETTINGS.canvasScale, {
      name: `${I18N_ROOT}.SETTINGS.CANVAS_SCALE.NAME`,
      hint: `${I18N_ROOT}.SETTINGS.CANVAS_SCALE.HINT`,
      scope: "client",
      config: true,
      type: Number,
      default: 1.0,
      range: { min: 0.5, max: 2.0, step: 0.05 },
      onChange: () => globalThis.GinzzzuStickers?.refreshCanvasPlacement?.()
    });

    game.settings.register(NS, SETTINGS.defaultUiMode, {
      name: `${I18N_ROOT}.SETTINGS.DEFAULT_UI_MODE.NAME`,
      hint: `${I18N_ROOT}.SETTINGS.DEFAULT_UI_MODE.HINT`,
      scope: "world",
      config: true,
      type: String,
      choices: {
        standard: t("SETTINGS.DEFAULT_UI_MODE.STANDARD"),
        compact: t("SETTINGS.DEFAULT_UI_MODE.COMPACT")
      },
      default: "standard"
    });

    game.settings.register(NS, SETTINGS.visible, {
      scope: "world",
      config: false,
      type: Boolean,
      default: true,
      onChange: () => globalThis.GinzzzuStickers?.refreshVisibility?.()
    });

    game.settings.register(NS, SETTINGS.autoShowOnSceneChange, {
      name: `${I18N_ROOT}.SETTINGS.AUTO_SHOW_ON_SCENE_CHANGE.NAME`,
      hint: `${I18N_ROOT}.SETTINGS.AUTO_SHOW_ON_SCENE_CHANGE.HINT`,
      scope: "client",
      config: true,
      type: Boolean,
      default: false
    });

    game.settings.register(NS, SETTINGS.layoutByWorld, {
      scope: "client",
      config: false,
      type: Object,
      default: {}
    });

    game.settings.register(NS, SETTINGS.lastColor, {
      scope: "client",
      config: false,
      type: String,
      default: "parchment"
    });

    game.settings.register(NS, SETTINGS.tokenConnectorsVisible, {
      scope: "client",
      config: false,
      type: Boolean,
      default: true,
      onChange: () => globalThis.GinzzzuStickers?.refreshTokenConnectors?.()
    });

    game.settings.register(NS, SETTINGS.tokenConnectorDefaultMode, {
      name: `${I18N_ROOT}.SETTINGS.TOKEN_CONNECTORS.DEFAULT_MODE_NAME`,
      hint: `${I18N_ROOT}.SETTINGS.TOKEN_CONNECTORS.DEFAULT_MODE_HINT`,
      scope: "world",
      config: true,
      type: String,
      choices: {
        hidden: t("TOKEN_CONNECTOR.MODES.HIDDEN"),
        hover: t("TOKEN_CONNECTOR.MODES.HOVER"),
        always: t("TOKEN_CONNECTOR.MODES.ALWAYS")
      },
      default: "hover"
    });

    game.settings.register(NS, SETTINGS.tokenConnectorWidth, {
      name: `${I18N_ROOT}.SETTINGS.TOKEN_CONNECTORS.WIDTH_NAME`,
      hint: `${I18N_ROOT}.SETTINGS.TOKEN_CONNECTORS.WIDTH_HINT`,
      scope: "world",
      config: true,
      type: Number,
      default: 2,
      range: { min: 1, max: 4, step: 0.5 },
      onChange: () => globalThis.GinzzzuStickers?.refreshTokenConnectors?.()
    });

    game.settings.register(NS, SETTINGS.tokenConnectorOpacity, {
      name: `${I18N_ROOT}.SETTINGS.TOKEN_CONNECTORS.OPACITY_NAME`,
      hint: `${I18N_ROOT}.SETTINGS.TOKEN_CONNECTORS.OPACITY_HINT`,
      scope: "world",
      config: true,
      type: Number,
      default: 0.85,
      range: { min: 0.2, max: 1, step: 0.05 },
      onChange: () => globalThis.GinzzzuStickers?.refreshTokenConnectors?.()
    });

    game.settings.register(NS, SETTINGS.tokenConnectorEndpoint, {
      name: `${I18N_ROOT}.SETTINGS.TOKEN_CONNECTORS.ENDPOINT_NAME`,
      hint: `${I18N_ROOT}.SETTINGS.TOKEN_CONNECTORS.ENDPOINT_HINT`,
      scope: "world",
      config: true,
      type: Boolean,
      default: true,
      onChange: () => globalThis.GinzzzuStickers?.refreshTokenConnectors?.()
    });

    game.settings.registerMenu(NS, "journalManager", {
      name: `${I18N_ROOT}.JOURNAL_SETTINGS.MENU_NAME`,
      label: `${I18N_ROOT}.JOURNAL_SETTINGS.MENU_LABEL`,
      hint: `${I18N_ROOT}.JOURNAL_SETTINGS.MENU_HINT`,
      icon: "fa-solid fa-book-open",
      type: StickerJournalSettings,
      restricted: true
    });
  });
})();
