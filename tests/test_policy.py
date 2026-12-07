import pathlib,subprocess,tempfile,unittest,shutil
ROOT=pathlib.Path(__file__).resolve().parents[1]
class PolicyTest(unittest.TestCase):
 def test_policy_and_history(self):
  source=r'''
#include <cassert>
#include <cstring>
#include "AutomationPolicy.h"
using namespace esphome::siedle_inhome_bus;
int main(){
 // Weekdays use Monday=bit0 and correctly attribute overnight tails to the preceding day.
 assert(AutomationPolicy::window_active(1,2,9*60,8*60,10*60));
 assert(!AutomationPolicy::window_active(1,3,9*60,8*60,10*60));
 assert(AutomationPolicy::window_active(1,3,60,22*60,2*60));
 assert(!AutomationPolicy::window_active(1,3,2*60,22*60,2*60));
 assert(!AutomationPolicy::window_active(127,2,600,600,600));
 assert(AutomationPolicy::duration_ms(NAN,60000,30,240)==1800000);
 assert(AutomationPolicy::duration_ms(INFINITY,3600000,4,24)==14400000);
 assert(AutomationPolicy::duration_ms(24,3600000,4,24)==86400000);
 assert(AutomationPolicy::duration_ms(-1,60000,30,240)==1800000);
 assert(AutomationPolicy::duration_ms(1000000,60000,30,240)==1800000);
 AutomationPolicy p;p.set_mode(1,60000,0xfffffff0);
 assert(p.remaining(0xfffffff0)==60);assert(p.remaining(0x000003d8)==59);
 p.set_mode(1,1800000,100);auto revision=p.revision();
 assert(p.expires_at_utc(200,1000000)==1001800);
 // Repeated refreshes and second rounding cannot move the UTC deadline or generate extra states.
 assert(p.expires_at_utc(10100,1000010)==1001800);assert(p.revision()==revision);
 assert(p.remaining(10100)==1790);
 assert(p.remaining(20100)==1780);assert(p.expires_at_utc(20100,1000020)==1001800);
 p.clock_updated();assert(p.expires_at_utc(20100,1001020)==1002800);
 assert(!strcmp(opener_result_code("Cancelled: automatic opening no longer allowed"),"automatic_cancelled"));
 assert(!strcmp(opener_result_code("Sending disabled (update in progress)"),"update_in_progress"));
 assert(!strcmp(opener_result_code("Cancelled: door opener disabled"),"cancelled"));
 assert(!strcmp(opener_result_code("Blocked: door opener disabled"),"disabled"));
 p.set_mode(3,0,100);
 auto status=[&](bool enabled,bool clock,uint16_t minute,bool second=false){return p.status(3,enabled,clock,2,minute,1,480,600,second,960,1080,200);};
 assert(!strcmp(status(true,true,500),"armed"));assert(!strcmp(status(false,true,500),"disabled"));
 assert(!strcmp(status(true,false,500),"clock_invalid"));assert(!strcmp(status(true,true,1000),"outside_schedule"));
 assert(!strcmp(status(true,true,1000,true),"armed"));
 assert(!strcmp(p.status(3,true,true,2,500,1,480,600,false,960,1080,200,false),"hotspot_blocked"));
 ActivityHistory h;for(int i=0;i<110;i++)h.add("Doorbell rang - entrance",1000000+i,i);
 assert(h.size()==96);assert(h.storage.records[h.storage.head].uptime==109);
 assert(h.json(0,24).size()<4096);assert(h.json(96,24)=="[]");
 auto persisted=h.storage;ActivityHistory restored;restored.storage=persisted;restored.validate();assert(restored.size()==96);
 h.prune(1000000+3*86400+200);assert(h.size()==96); // 3.8.5 retains the last 96 entries without an age limit.
 ActivityHistory labels;labels.add("Unlock requested - your handset",1000000,1);
 assert(labels.at(0).find("Unlock requested - your handset")!=std::string::npos);
 labels.add("Addresses learned: entrance 16, handset 20",1000000,1);assert(labels.at(0).find("entrance 16, handset 20")!=std::string::npos);
 assert(sizeof(ActivityHistory::Storage)<1400);
 ActivityHistory addressed;
 addressed.add_handset_unlock(false,20,16,1000000,10);
 addressed.add_handset_unlock(true,21,16,1000003,13);
 assert(addressed.at(0).find("your handset, address: 21, entrance: 16")!=std::string::npos);
 ActivityHistory saved;saved.storage=addressed.storage;saved.validate();
 assert(saved.at(1).find("another handset, address: 20, entrance: 16")!=std::string::npos);
 assert(saved.json().find("address: 20")!=std::string::npos);

 // UTC/uptime have one-second resolution: reusing note slots within one second must
 // not assign a new request's note to an older record.
 ActivityHistory notes;
 for(int i=0;i<20;i++)notes.add("Unlock sent - ESP32",1000000,5,"note-"+std::to_string(i));
 for(int i=0;i<8;i++)assert(notes.note(notes.storage.records[(notes.storage.head+i)%96])=="note-"+std::to_string(19-i));
 for(int i=8;i<20;i++)assert(notes.note(notes.storage.records[(notes.storage.head+i)%96]).empty());
 // Preserve offline diagnostics across reboots without dating them against the next boot.
 ActivityHistory offline;offline.add("WiFi disconnected",0,20,"lost WiFi");
 offline.retain_previous_boot();offline.add("Device restarted",0,0,"new boot");
 auto before=offline.revision();offline.backfill(1000000,10);assert(offline.revision()>before);
 assert(offline.at(0).find("+0s")==std::string::npos);
 assert(offline.at(1).find("+20s (previous boot)")!=std::string::npos);
 assert(offline.at(1).find("lost WiFi")!=std::string::npos);
 before=offline.revision();offline.backfill(1000001,11);assert(offline.revision()==before);
 assert(ActivityHistory::clean_note(std::string(1000000,'x')).size()==47);
 // Keep the existing persisted layout and new diagnostic codes across a cold restore.
 labels.add("DNS resolution failed",1000000,2);labels.add("WiFi disconnected",1000001,3);
 ActivityHistory rebooted;rebooted.storage=labels.storage;rebooted.notes=labels.notes;
 rebooted.validate();rebooted.prune(0,true);
 assert(rebooted.at(0).find("WiFi disconnected")!=std::string::npos);
 assert(rebooted.at(1).find("DNS resolution failed")!=std::string::npos);
 assert(rebooted.at(2).find("Addresses learned")!=std::string::npos);
 labels.add("Device restarted",0,0,"reset=9, boot=4");labels.backfill(1000010,10);
 assert(labels.at(0).find("reset=9, boot=4")!=std::string::npos);
}
'''
  with tempfile.TemporaryDirectory() as temp:
   p=pathlib.Path(temp);(p/'test.cpp').write_text(source)
   subprocess.run([shutil.which('clang++')or'g++','-std=c++17','-fsanitize=address,undefined','-I'+str(ROOT/'firmware/components/siedle_inhome_bus'),str(p/'test.cpp'),'-o',str(p/'test')],check=True)
   subprocess.run([str(p/'test')],check=True)
