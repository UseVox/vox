/*!
 * Copyright (C) Microsoft Corporation. All rights reserved.
 * This file is auto-generated. Do not modify it manually.
 * Changes to this file may be overwritten.
 */

export const dataSourcesInfo = {
  "accounts": {
    "tableId": "",
    "version": "",
    "primaryKey": "accountid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "contacts": {
    "tableId": "",
    "version": "",
    "primaryKey": "contactid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vox_aimodels": {
    "tableId": "",
    "version": "",
    "primaryKey": "vox_aimodelid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vox_ask": {
    "tableId": "",
    "version": "",
    "primaryKey": "",
    "dataSourceType": "Dataverse",
    "apis": {
      "vox_Ask": {
        "path": "/api/data/v9.2/vox_Ask",
        "method": "POST",
        "parameters": [
          {
            "name": "Question",
            "in": "body",
            "required": true,
            "type": "string"
          },
          {
            "name": "FiltersJson",
            "in": "body",
            "required": false,
            "type": "string"
          },
          {
            "name": "HistoryJson",
            "in": "body",
            "required": false,
            "type": "string"
          }
        ],
        "responseInfo": {
          "200": {
            "type": "object"
          }
        }
      }
    }
  },
  "vox_backfillpage": {
    "tableId": "",
    "version": "",
    "primaryKey": "",
    "dataSourceType": "Dataverse",
    "apis": {
      "vox_BackfillPage": {
        "path": "/api/data/v9.2/vox_BackfillPage",
        "method": "POST",
        "parameters": [
          {
            "name": "EntityName",
            "in": "body",
            "required": true,
            "type": "string"
          },
          {
            "name": "Since",
            "in": "body",
            "required": true,
            "type": "string"
          },
          {
            "name": "PageCookie",
            "in": "body",
            "required": false,
            "type": "string"
          },
          {
            "name": "PageNumber",
            "in": "body",
            "required": false,
            "type": "string"
          }
        ],
        "responseInfo": {
          "200": {
            "type": "object"
          }
        }
      }
    }
  },
  "vox_capturebatch": {
    "tableId": "",
    "version": "",
    "primaryKey": "",
    "dataSourceType": "Dataverse",
    "apis": {
      "vox_CaptureBatch": {
        "path": "/api/data/v9.2/vox_CaptureBatch",
        "method": "POST",
        "parameters": [
          {
            "name": "EntityName",
            "in": "body",
            "required": true,
            "type": "string"
          },
          {
            "name": "Ids",
            "in": "body",
            "required": true,
            "type": "array"
          }
        ],
        "responseInfo": {
          "200": {
            "type": "object"
          }
        }
      }
    }
  },
  "vox_channelsources": {
    "tableId": "",
    "version": "",
    "primaryKey": "vox_channelsourceid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vox_configurations": {
    "tableId": "",
    "version": "",
    "primaryKey": "vox_configurationid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vox_conversationinsights": {
    "tableId": "",
    "version": "",
    "primaryKey": "vox_conversationinsightid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vox_dimensions": {
    "tableId": "",
    "version": "",
    "primaryKey": "vox_dimensionid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vox_discover": {
    "tableId": "",
    "version": "",
    "primaryKey": "",
    "dataSourceType": "Dataverse",
    "apis": {
      "vox_Discover": {
        "path": "/api/data/v9.2/vox_Discover",
        "method": "POST",
        "parameters": [],
        "responseInfo": {
          "200": {
            "type": "object"
          }
        }
      }
    }
  },
  "vox_explain": {
    "tableId": "",
    "version": "",
    "primaryKey": "",
    "dataSourceType": "Dataverse",
    "apis": {
      "vox_Explain": {
        "path": "/api/data/v9.2/vox_Explain",
        "method": "POST",
        "parameters": [
          {
            "name": "Kind",
            "in": "body",
            "required": true,
            "type": "string"
          },
          {
            "name": "TopicId",
            "in": "body",
            "required": true,
            "type": "string"
          },
          {
            "name": "FiltersJson",
            "in": "body",
            "required": false,
            "type": "string"
          },
          {
            "name": "Force",
            "in": "body",
            "required": false,
            "type": "boolean"
          }
        ],
        "responseInfo": {
          "200": {
            "type": "object"
          }
        }
      }
    }
  },
  "vox_industrytemplates": {
    "tableId": "",
    "version": "",
    "primaryKey": "vox_industrytemplateid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vox_issues": {
    "tableId": "",
    "version": "",
    "primaryKey": "vox_issueid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vox_metricdailies": {
    "tableId": "",
    "version": "",
    "primaryKey": "vox_metricdailyid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vox_metricdimensions": {
    "tableId": "",
    "version": "",
    "primaryKey": "vox_metricdimensionid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vox_metricintervals": {
    "tableId": "",
    "version": "",
    "primaryKey": "vox_metricintervalid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vox_phrasedailies": {
    "tableId": "",
    "version": "",
    "primaryKey": "vox_phrasedailyid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vox_prompttemplates": {
    "tableId": "",
    "version": "",
    "primaryKey": "vox_prompttemplateid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vox_refreshrollups": {
    "tableId": "",
    "version": "",
    "primaryKey": "",
    "dataSourceType": "Dataverse",
    "apis": {
      "vox_RefreshRollups": {
        "path": "/api/data/v9.2/vox_RefreshRollups",
        "method": "POST",
        "parameters": [
          {
            "name": "Since",
            "in": "body",
            "required": false,
            "type": "string"
          },
          {
            "name": "RangeFrom",
            "in": "body",
            "required": false,
            "type": "string"
          },
          {
            "name": "RangeTo",
            "in": "body",
            "required": false,
            "type": "string"
          }
        ],
        "responseInfo": {
          "200": {
            "type": "object"
          }
        }
      }
    }
  },
  "vox_signals": {
    "tableId": "",
    "version": "",
    "primaryKey": "vox_signalid",
    "dataSourceType": "Dataverse",
    "apis": {}
  },
  "vox_suggesttopics": {
    "tableId": "",
    "version": "",
    "primaryKey": "",
    "dataSourceType": "Dataverse",
    "apis": {
      "vox_SuggestTopics": {
        "path": "/api/data/v9.2/vox_SuggestTopics",
        "method": "POST",
        "parameters": [
          {
            "name": "Industry",
            "in": "body",
            "required": false,
            "type": "string"
          },
          {
            "name": "CompanyDescription",
            "in": "body",
            "required": false,
            "type": "string"
          },
          {
            "name": "TemplateJson",
            "in": "body",
            "required": false,
            "type": "string"
          }
        ],
        "responseInfo": {
          "200": {
            "type": "object"
          }
        }
      }
    }
  },
  "vox_synccapturesteps": {
    "tableId": "",
    "version": "",
    "primaryKey": "",
    "dataSourceType": "Dataverse",
    "apis": {
      "vox_SyncCaptureSteps": {
        "path": "/api/data/v9.2/vox_SyncCaptureSteps",
        "method": "POST",
        "parameters": [],
        "responseInfo": {
          "200": {
            "type": "object"
          }
        }
      }
    }
  },
  "vox_testmodel": {
    "tableId": "",
    "version": "",
    "primaryKey": "",
    "dataSourceType": "Dataverse",
    "apis": {
      "vox_TestModel": {
        "path": "/api/data/v9.2/vox_TestModel",
        "method": "POST",
        "parameters": [
          {
            "name": "Endpoint",
            "in": "body",
            "required": true,
            "type": "string"
          },
          {
            "name": "Deployment",
            "in": "body",
            "required": true,
            "type": "string"
          },
          {
            "name": "ApiKey",
            "in": "body",
            "required": false,
            "type": "string"
          },
          {
            "name": "AuthMode",
            "in": "body",
            "required": false,
            "type": "string"
          }
        ],
        "responseInfo": {
          "200": {
            "type": "object"
          }
        }
      }
    }
  },
  "vox_topics": {
    "tableId": "",
    "version": "",
    "primaryKey": "vox_topicid",
    "dataSourceType": "Dataverse",
    "apis": {}
  }
};
