#pragma once
#include "esphome/core/defines.h"
#ifdef USE_WEBSERVER
#include "esphome/components/web_server_base/web_server_base.h"
#include "DashboardIcons.h"
#include <functional>
#include <string>
#include <memory>
#include <new>
#include "AutomationPolicy.h"
#include "esphome/core/helpers.h"
#include "esphome/components/json/json_util.h"
#ifdef USE_CAPTIVE_PORTAL
#include "esphome/components/captive_portal/captive_portal.h"
#include "esphome/components/wifi/wifi_component.h"
#endif

namespace esphome::siedle_inhome_bus::dashboard_assets {

// Discovery tools read this HTML without executing the dashboard JavaScript.
inline constexpr uint8_t INDEX_HTML[] PROGMEM = R"HTML(<!DOCTYPE html><html lang="de"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Siedle · Hauseingang</title><link rel="icon" href="/favicon.ico" sizes="16x16 32x32"><link rel="icon" type="image/png" href="/favicon.png" sizes="32x32"><link rel="icon" type="image/svg+xml" href="/favicon.svg"><link rel="apple-touch-icon" href="/apple-touch-icon.png" sizes="180x180"><link rel="stylesheet" href="/0.css?v=1.0.0"></head><body><script type="module" src="/0.js?v=1.0.0"></script><esp-app></esp-app></body></html>)HTML";

struct Asset {
  const uint8_t *data;
  size_t size;
  const char *type;
  const char *cache;
};

inline constexpr Asset INDEX{INDEX_HTML, sizeof(INDEX_HTML)-1, "text/html; charset=utf-8", "no-cache"};
inline constexpr Asset SVG{FAVICON_SVG, sizeof(FAVICON_SVG), "image/svg+xml", "public, max-age=86400"};
inline constexpr Asset PNG{FAVICON_PNG, sizeof(FAVICON_PNG), "image/png", "public, max-age=86400"};
inline constexpr Asset APPLE{APPLE_TOUCH_PNG, sizeof(APPLE_TOUCH_PNG), "image/png", "public, max-age=86400"};
inline constexpr Asset ICO{FAVICON_ICO, sizeof(FAVICON_ICO), "image/x-icon", "public, max-age=86400"};

inline const Asset *find_asset(StringRef path) {
  if (path == "/") return &INDEX;
  if (path == "/favicon.svg") return &SVG;
  if (path == "/favicon.png") return &PNG;
  if (path == "/apple-touch-icon.png") return &APPLE;
  if (path == "/favicon.ico") return &ICO;
  return nullptr;
}

// Connectivity checks of Android, iOS/macOS, Windows and Firefox. On the fallback hotspot they are
// redirected to the dashboard, so the phone's "sign in to network" popup shows it instead of the
// WiFi setup page of the captive portal (still reachable at any other address, e.g. /wifi).
inline bool is_connectivity_check(StringRef path) {
  return path == "/generate_204" || path == "/gen_204" || path == "/hotspot-detect.html" ||
         path == "/library/test/success.html" || path == "/connecttest.txt" || path == "/ncsi.txt" ||
         path == "/redirect" || path == "/success.txt" || path == "/canonical.html";
}

inline bool captive_portal_active() {
#ifdef USE_CAPTIVE_PORTAL
  return captive_portal::global_captive_portal != nullptr && captive_portal::global_captive_portal->is_active();
#else
  return false;
#endif
}

class DashboardAssets final : public AsyncWebHandler {
 public:
  using HistoryReader = std::function<ActivityHistory()>;
  using StatusReader = std::function<std::string()>;
  DashboardAssets(HistoryReader history = {}, StatusReader status = {})
      : history_(std::move(history)), status_(std::move(status)) {}
  // Called only from ESPHome's main task. HTTP runs on the httpd task; it reads copies
  // under this mutex and never touches live history/sensor strings or ArduinoJson state.
  void refresh_history() {
    if (!history_) return;
    auto snapshot = history_();
    LockGuard guard{mutex_};
    if (!history_ready_ || history_snapshot_.revision() != snapshot.revision()) {
      history_snapshot_ = std::move(snapshot);
      history_ready_ = true;
      history_revision_++;
    }
  }
  void refresh_status() {
    if (!status_) return;
    std::string status = status_();
    LockGuard guard{mutex_};
    status_json_.swap(status);
  }
  static int history_page(StringRef path) {
    if (path == "/siedle/history/1") return 1;
    if (path == "/siedle/history/2") return 2;
    if (path == "/siedle/history/3") return 3;
    if (path == "/siedle/history/4") return 4;
    return 0;
  }
  bool canHandle(AsyncWebServerRequest *request) const override {
    if (request->method() != HTTP_GET) return false;
    char url[AsyncWebServerRequest::URL_BUF_SIZE];
    auto path = request->url_to(url);
    return find_asset(path) != nullptr || (history_ && history_page(path)) ||
           (status_ && path == "/siedle/status") || (captive_portal_active() && is_connectivity_check(path));
  }
  void handleRequest(AsyncWebServerRequest *request) override {
    char url[AsyncWebServerRequest::URL_BUF_SIZE];
    auto path = request->url_to(url);
    const int page = history_page(path);
    if ((page && history_) || (path == "/siedle/status" && status_)) {
      std::string body;
      uint32_t revision;
      bool ready;
      // Keep the HTTP task's stack small. This copy lives only for one history read.
      std::unique_ptr<ActivityHistory> snapshot;
      if (page) {
        snapshot.reset(new (std::nothrow) ActivityHistory());
        if (!snapshot) { request->send(503); return; }
      }
      {
        LockGuard guard{mutex_};
        ready = !page || history_ready_;
        if (page && ready) *snapshot = history_snapshot_;
        if (!page) body = status_json_;
        revision = history_revision_;
      }
      if (!ready) { request->send(503); return; }
      if (page) body = snapshot->json((page - 1) * 24, 24);
      if (body.empty()) { request->send(503); return; }
      auto *response = request->beginResponse(200, "application/json", body.c_str());
      // IDF borrows header strings until send(): keep this storage alive through the call.
      const std::string revision_text = std::to_string(revision);
      if (page) response->addHeader("X-Siedle-History-Revision", revision_text.c_str());
      response->addHeader("Cache-Control", "no-store");
      response->addHeader("X-Content-Type-Options", "nosniff");
      request->send(response);
      return;
    }
    const auto *asset = find_asset(path);
#ifdef USE_CAPTIVE_PORTAL
    if (!asset && captive_portal_active() && is_connectivity_check(path)) {
      char ip[network::IP_ADDRESS_BUFFER_SIZE];
      wifi::global_wifi_component->wifi_soft_ap_ip().str_to(ip);
      request->redirect(std::string("http://") + ip + "/");
      return;
    }
#endif
    if (!asset) { request->send(404); return; }
    // Serve directly from flash; no filesystem, background task or image-sized heap copy.
    auto *response = request->beginResponse(200, asset->type, asset->data, asset->size);
    response->addHeader("Cache-Control", asset->cache);
    response->addHeader("X-Content-Type-Options", "nosniff");
    request->send(response);
  }
 private:
  HistoryReader history_;
  StatusReader status_;
  Mutex mutex_;
  ActivityHistory history_snapshot_;
  bool history_ready_{false};
  std::string status_json_;
  uint32_t history_revision_{0};
};

inline DashboardAssets *dashboard_handler = nullptr;
inline void refresh_dashboard_history() { if (dashboard_handler) dashboard_handler->refresh_history(); }
inline void refresh_dashboard_status() { if (dashboard_handler) dashboard_handler->refresh_status(); }
inline void register_dashboard_assets(DashboardAssets::HistoryReader history = {}, DashboardAssets::StatusReader status = {}) {
  auto *base = web_server_base::global_web_server_base;
  if (base) {
    dashboard_handler = new DashboardAssets(std::move(history), std::move(status));
    base->add_handler(dashboard_handler);
  }
}
}  // namespace esphome::siedle_inhome_bus::dashboard_assets
#endif  // USE_WEBSERVER
