# Setup

## 1. Clone Repository
```bash
git clone https://github.com/ardyfirmansiah-max/hash-minner.git
cd hash-minner

npm install

#buat file .env
nano .env lalu isi seperti berikut

PRIVATE_KEY=isi_private_key_wallet
RPC_URL=https://your-rpc-url
WORKER=8
AUTOCLAIM_INTERVAL=1

#Keterangan
PRIVATE_KEY = private key wallet tanpa tanda kutip
RPC_URL = endpoint RPC ethereum
WORKER = core/vcpu yang digunakan
AUTOCLAIM_INTERVAL = interval autoclaim dalam menit

#Run Bot
npm start

#jalan dilatar belakang
screen -S minning
dan jalankan disitu
#jika ingin keluar screen
ctrl A+D
#jika ingin masuk screen lagi
screen -r minning