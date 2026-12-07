import pathlib, shutil, subprocess, tempfile, unittest
ROOT = pathlib.Path(__file__).resolve().parents[1]
class NetworkTest(unittest.TestCase):
    def test_passive_link_outages_and_recovery(self):
        source = r'''
#include <cassert>
#include <string>
#include <vector>
#include "NetworkHealth.h"
using esphome::siedle_inhome_bus::NetworkHealth;
int main(){
 NetworkHealth health;std::vector<std::string> events;
 auto record=[&](const char *event){events.emplace_back(event);};
 // Startup without a connection is not a lost connection.
 for(unsigned i=0;i<100000;i++)health.poll(false,false,record);
 assert(events.empty()&&health.wifi_disconnects()==0&&health.api_disconnects()==0);
 health.poll(true,true,record);assert(events.empty());
 health.poll(true,false,record);assert(events.back()=="API disconnected"&&health.api_disconnects()==1);
 for(unsigned i=0;i<100000;i++)health.poll(true,false,record);
 assert(events.size()==1&&health.api_disconnects()==1);
 health.poll(true,true,record);assert(events.back()=="API restored");
 health.poll(false,false,record);assert(health.wifi_disconnects()==1&&health.api_disconnects()==2);
 health.poll(true,true,record);assert(events.back()=="API restored");
 // Simulate repeated server/router restarts, with no accumulating state or background work.
 for(unsigned i=0;i<100000;i++){health.poll(false,false,record);health.poll(true,true,record);events.clear();}
 assert(health.wifi_disconnects()==100001&&health.api_disconnects()==100002);
}
'''
        with tempfile.TemporaryDirectory() as temp:
            root=pathlib.Path(temp);(root/'test.cpp').write_text(source)
            subprocess.run([shutil.which('clang++') or 'g++','-std=c++17','-fsanitize=address,undefined',
                '-I'+str(ROOT/'firmware/components/siedle_inhome_bus'),str(root/'test.cpp'),'-o',str(root/'test')],check=True)
            subprocess.run([str(root/'test')],check=True,timeout=10)
