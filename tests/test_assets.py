"""Exercise the production HTTP handler and validate the embedded icon containers."""
import pathlib, re, shutil, struct, subprocess, tempfile, unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
COMPONENT = ROOT/'firmware/components/siedle_inhome_bus'

class AssetTest(unittest.TestCase):
    def test_icon_formats_and_discovery(self):
        source = (COMPONENT/'DashboardIcons.h').read_text()
        assets = {name:bytes(map(int,re.findall(r'\d+',data))) for name,data in re.findall(r'uint8_t (\w+)\[\] PROGMEM = \{(.*?)\};',source,re.S)}
        for name,size in [('FAVICON_PNG',32),('APPLE_TOUCH_PNG',180)]:
            blob=assets[name];self.assertEqual(blob[:8],b'\x89PNG\r\n\x1a\n');self.assertEqual(struct.unpack('>II',blob[16:24]),(size,size))
        ico=assets['FAVICON_ICO'];self.assertEqual(struct.unpack('<HHH',ico[:6]),(0,1,2))
        for i in range(2):
            *_,length,offset=struct.unpack('<BBBBHHII',ico[6+16*i:22+16*i]);self.assertEqual(ico[offset:offset+8],b'\x89PNG\r\n\x1a\n');self.assertLessEqual(offset+length,len(ico))
        html=re.search(r'R"HTML\((.*?)\)HTML"',(COMPONENT/'DashboardAssets.h').read_text(),re.S).group(1)
        for path in ['/favicon.ico','/favicon.png','/favicon.svg','/apple-touch-icon.png','/0.css','/0.js']:self.assertIn('"'+path,html)
        self.assertNotIn('href=data:',html)

    def test_production_handler_preserves_entity_and_captive_portal_routes(self):
        stub = r'''
#pragma once
#include <cstdint>
#include <string>
#include <string_view>
#include <span>
#include <cstring>
#include <map>
namespace esphome { using StringRef=std::string_view; }
enum Method {HTTP_GET,HTTP_POST};
struct AsyncWebServerResponse {
 const uint8_t *data;size_t size;std::string type;std::string content;std::map<std::string,std::string> headers;
 void addHeader(const char *key,const char *value) {headers[key]=value;}
};
struct AsyncWebServerRequest {
 static constexpr size_t URL_BUF_SIZE=128;
 Method verb;std::string path;int status=0;AsyncWebServerResponse *response=nullptr;
 Method method() const {return verb;}
 esphome::StringRef url_to(std::span<char,URL_BUF_SIZE> out) {auto p=path.substr(0,path.find('?'));std::memcpy(out.data(),p.c_str(),p.size()+1);return {out.data(),p.size()};}
 AsyncWebServerResponse *beginResponse(int code,const char *type,const uint8_t *data,size_t size){status=code;return response=new AsyncWebServerResponse{data,size,type};}
 AsyncWebServerResponse *beginResponse(int code,const char *type,const char *body){status=code;response=new AsyncWebServerResponse{nullptr,0,type,body};response->data=reinterpret_cast<const uint8_t*>(response->content.data());response->size=response->content.size();return response;}
 void send(AsyncWebServerResponse *){} void send(int code){status=code;}
 ~AsyncWebServerRequest(){delete response;}
};
struct AsyncWebHandler {virtual ~AsyncWebHandler()=default;virtual bool canHandle(AsyncWebServerRequest *)const{return false;}virtual void handleRequest(AsyncWebServerRequest *){}};
namespace esphome::web_server_base {struct WebServerBase {void add_handler(AsyncWebHandler *){}};inline WebServerBase *global_web_server_base=nullptr;}
'''
        test = r'''
#include <cassert>
#include "DashboardAssets.h"
using namespace esphome::siedle_inhome_bus::dashboard_assets;
int main(){
 DashboardAssets handler;
 for(auto path:{"/","/favicon.ico","/favicon.svg","/favicon.png","/apple-touch-icon.png","/favicon.svg?v=1"}){
  AsyncWebServerRequest request{HTTP_GET,path};assert(handler.canHandle(&request));handler.handleRequest(&request);
  assert(request.status==200 && request.response && request.response->size>0);
 }
 for(auto path:{"/events","/0.js","/0.css","/button/Door opener/press","/wifi","/favicon.svg/else"}){
  AsyncWebServerRequest request{HTTP_GET,path};assert(!handler.canHandle(&request));
 }
 // These routes are explicit and return immutable copies made on the main task.
 esphome::siedle_inhome_bus::ActivityHistory history;
 history.add("Doorbell rang - entrance",1000000,1);
 auto page_one=history.json();int main_reads=0;
 DashboardAssets data([&](){main_reads++;return history;},[&](){main_reads++;return "{\"uptime\":123}";});
 AsyncWebServerRequest early{HTTP_GET,"/siedle/status"};data.handleRequest(&early);assert(early.status==503);
 data.refresh_history();data.refresh_status();assert(main_reads==2);
 for(auto path:{"/siedle/history/1","/siedle/history/2","/siedle/history/3","/siedle/history/4","/siedle/status"}){
   AsyncWebServerRequest req{HTTP_GET,path};assert(data.canHandle(&req));data.handleRequest(&req);
   assert(req.status==200&&req.response->type=="application/json"&&req.response->headers["Cache-Control"]=="no-store");
   if(std::string(path)=="/siedle/history/1")assert(req.response->content==page_one);
 }
 AsyncWebServerRequest first{HTTP_GET,"/siedle/history/1"};data.handleRequest(&first);
 assert(first.response->headers["X-Siedle-History-Revision"]=="1");
 assert(main_reads==2); // HTTP must never invoke callbacks reading mutable device state.
 data.refresh_history();
 AsyncWebServerRequest same{HTTP_GET,"/siedle/history/1"};data.handleRequest(&same);
 assert(same.response->headers["X-Siedle-History-Revision"]=="1");
 history.add_handset_unlock(false,24,16,1000003,4);data.refresh_history();
 AsyncWebServerRequest changed{HTTP_GET,"/siedle/history/1"};data.handleRequest(&changed);
 assert(changed.response->headers["X-Siedle-History-Revision"]=="2");
 // All 96 records and their notes survive the compact snapshot. HTTP reads no live state.
 for(unsigned i=0;i<100;i++)history.add_handset_unlock(false,24,16,1000010+i,10+i);
 for(unsigned i=0;i<8;i++)history.add("Unlock sent - ESP32",1000110+i,110+i,"note "+std::to_string(i));
 data.refresh_history();auto reads=main_reads;
 for(int page=1;page<=4;page++){
   AsyncWebServerRequest req{HTTP_GET,"/siedle/history/"+std::to_string(page)};data.handleRequest(&req);
   assert(req.response->content==history.json((page-1)*24,24));
 }
 const auto saved=history.json();history.add("WiFi disconnected",1000200,200);
 AsyncWebServerRequest stable{HTTP_GET,"/siedle/history/1"};data.handleRequest(&stable);
 assert(stable.response->content==saved&&main_reads==reads);
 size_t text_bytes=0,text_capacity=0;for(int page=0;page<4;page++){auto json=history.json(page*24,24);text_bytes+=json.size();text_capacity+=json.capacity();}
 assert(sizeof(history)<2000&&text_bytes>6000);
 std::printf("Compact history: %zu bytes; serialized pages: %zu bytes, reserved text capacity: %zu bytes\n",sizeof(history),text_bytes,text_capacity);
 for(auto path:{"/siedle/history/0","/siedle/history/5","/siedle/history/1/extra","/siedle/history/01"}){
   AsyncWebServerRequest req{HTTP_GET,path};assert(!data.canHandle(&req));
 }
 AsyncWebServerRequest forbidden{HTTP_POST,"/siedle/history/1"};assert(!data.canHandle(&forbidden));
 AsyncWebServerRequest post{HTTP_POST,"/"};assert(!handler.canHandle(&post));
}
'''
        with tempfile.TemporaryDirectory() as temp:
            p=pathlib.Path(temp);(p/'esphome/core').mkdir(parents=True);(p/'esphome/components/web_server_base').mkdir(parents=True)
            (p/'esphome/components/json').mkdir(parents=True)
            (p/'esphome/components/json/json_util.h').write_text('')
            (p/'esphome/core/helpers.h').write_text('#pragma once\n#include <mutex>\nnamespace esphome {using Mutex=std::mutex;struct LockGuard{std::lock_guard<Mutex> guard;LockGuard(Mutex &m):guard(m){}};}\n')
            (p/'esphome/core/defines.h').write_text('#define USE_WEBSERVER\n');(p/'esphome/core/progmem.h').write_text('#define PROGMEM\n')
            (p/'esphome/components/web_server_base/web_server_base.h').write_text(stub);(p/'test.cpp').write_text(test)
            subprocess.run([shutil.which('clang++')or'g++','-std=c++20','-I'+str(p),'-I'+str(COMPONENT),str(p/'test.cpp'),'-o',str(p/'test')],check=True)
            subprocess.run([str(p/'test')],check=True)
