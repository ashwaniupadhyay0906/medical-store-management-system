/* Final responsive public footer layout.
   Keeps the existing footer content and makes the layout compact on phones,
   iPhones, tablets and large screens. */
(function(){
  const style = document.createElement('style');
  style.textContent = `
    /* Base: brand and developer share the first row; access copy sits below. */
    #public-home .public-contact.footer-enhanced{
      width:100%;
      box-sizing:border-box;
      display:grid !important;
      grid-template-columns:minmax(0,1.35fr) minmax(240px,.9fr) !important;
      grid-template-rows:auto auto !important;
      gap:28px 34px !important;
      align-items:start !important;
      padding:34px clamp(22px,6vw,7%) 28px !important;
      margin:0 !important;
      overflow:hidden;
    }

    #public-home .public-footer-brand,
    #public-home .footer-creator,
    #public-home .footer-access{
      min-width:0 !important;
      max-width:100%;
      box-sizing:border-box;
    }

    #public-home .public-footer-brand{grid-column:1 !important;grid-row:1 !important}
    #public-home .footer-creator{
      grid-column:2 !important;
      grid-row:1 !important;
      border-left:1px solid rgba(177,230,220,.28) !important;
      border-top:0 !important;
      padding:0 0 0 28px !important;
    }
    #public-home .footer-access{
      grid-column:1 / -1 !important;
      grid-row:2 !important;
      width:min(900px,100%);
      justify-self:center;
      text-align:center;
      border-top:1px solid rgba(177,230,220,.28) !important;
      padding:20px 10px 0 !important;
    }

    #public-home .public-footer-brand h3{
      justify-content:flex-start;
      margin:0 0 10px !important;
    }
    #public-home .public-footer-brand h3 .footer-brand-copy{
      align-items:flex-start;
      text-align:left;
    }
    #public-home .footer-feature-list{
      grid-template-columns:repeat(2,minmax(0,1fr)) !important;
      gap:5px 12px !important;
      margin-top:10px !important;
    }
    #public-home .footer-feature-list span{
      white-space:normal !important;
      overflow-wrap:anywhere;
      font-size:12px !important;
      padding:3px 5px !important;
    }
    #public-home .footer-feature-note{
      margin-top:10px !important;
      font-size:11px !important;
      line-height:1.45 !important;
    }
    #public-home .footer-creator strong{
      margin-bottom:8px !important;
    }
    #public-home .footer-creator p{
      overflow-wrap:anywhere;
    }
    #public-home .footer-access-title{
      margin-bottom:6px !important;
    }
    #public-home .footer-access-copy{
      max-width:900px;
      margin:0 auto !important;
      line-height:1.55 !important;
    }

    /* Phone + iPhone */
    @media (max-width:700px){
      #public-home .public-contact.footer-enhanced{
        grid-template-columns:1fr !important;
        grid-template-rows:auto auto auto !important;
        gap:20px !important;
        padding:26px 18px 22px !important;
        overflow:visible !important;
      }
      #public-home .public-footer-brand{grid-column:1 !important;grid-row:1 !important;}
      #public-home .footer-creator{
        grid-column:1 !important;
        grid-row:2 !important;
        padding:18px 0 0 !important;
        border-left:0 !important;
        border-top:1px solid rgba(177,230,220,.28) !important;
      }
      #public-home .footer-access{
        grid-column:1 !important;
        grid-row:3 !important;
        width:100% !important;
        padding:18px 0 0 !important;
      }
      #public-home .public-footer-brand h3{
        gap:8px !important;
      }
      #public-home .public-footer-brand h3 img{
        width:38px !important;
        height:38px !important;
      }
      #public-home .public-footer-brand h3 .footer-brand-copy b{
        font-size:14px !important;
      }
      #public-home .public-footer-brand h3 .footer-brand-copy small{
        font-size:6.8px !important;
        letter-spacing:.9px !important;
      }
      #public-home .footer-feature-list{
        grid-template-columns:repeat(2,minmax(0,1fr)) !important;
        gap:4px 7px !important;
      }
      #public-home .footer-feature-list span{
        font-size:9px !important;
        line-height:1.25 !important;
        padding:3px 2px !important;
      }
      #public-home .footer-feature-note{
        font-size:9px !important;
        line-height:1.35 !important;
      }
      #public-home .footer-creator strong,
      #public-home .footer-access-title{
        font-size:12px !important;
      }
      #public-home .footer-creator p,
      #public-home .footer-access-copy{
        font-size:9.5px !important;
        line-height:1.45 !important;
      }
      #public-home .footer-creator p b{
        font-size:10px !important;
      }
      #public-home .creator-photo{
        width:54px !important;
        height:54px !important;
        margin-top:9px !important;
      }
      #public-home .footer-version{
        margin-top:7px !important;
        font-size:8px !important;
        padding:3px 6px !important;
      }
      #public-home .footer-access{
        padding:15px 4px 0 !important;
      }
      #public-home .public-footer{
        padding:12px 14px max(12px,env(safe-area-inset-bottom)) !important;
        font-size:9px !important;
        line-height:1.45 !important;
      }
    }

    /* Small Android phones and narrow iPhones: keep the two-column footer.
       The reference layout uses brand/navigation on the left and developer on the right. */
    @media (max-width:420px){
      #public-home .public-contact.footer-enhanced{
        grid-template-columns:1fr !important;
        grid-template-rows:auto auto auto !important;
        gap:17px !important;
        padding:22px 12px 19px !important;
      }
      #public-home .public-footer-brand{grid-column:1 !important;grid-row:1 !important;}
      #public-home .footer-creator{
        grid-column:1 !important;
        grid-row:2 !important;
        padding:15px 0 0 !important;
        border-left:0 !important;
        border-top:1px solid rgba(177,230,220,.28) !important;
      }
      #public-home .footer-access{
        grid-column:1 !important;
        grid-row:3 !important;
        width:100% !important;
        padding:15px 0 0 !important;
      }
      #public-home .public-footer-brand h3 .footer-brand-copy b{
        font-size:12px !important;
      }
      #public-home .public-footer-brand h3 .footer-brand-copy small{
        font-size:5.8px !important;
      }
      #public-home .public-footer-brand h3 img{
        width:34px !important;
        height:34px !important;
      }
      #public-home .footer-feature-list{
        gap:3px 5px !important;
      }
      #public-home .footer-feature-list span{
        font-size:8px !important;
      }
      #public-home .footer-feature-note{
        font-size:8px !important;
      }
      #public-home .footer-creator strong,
      #public-home .footer-access-title{
        font-size:10.5px !important;
      }
      #public-home .footer-creator p,
      #public-home .footer-access-copy{
        font-size:8.2px !important;
      }
      #public-home .footer-creator p b{
        font-size:9px !important;
      }
      #public-home .creator-photo{
        width:46px !important;
        height:46px !important;
      }
    }

    /* Large screens: prevent an over-wide footer and keep everything centered. */
    @media (min-width:1000px){
      #public-home .public-contact.footer-enhanced{
        padding-left:max(7%,calc((100vw - 1320px)/2)) !important;
        padding-right:max(7%,calc((100vw - 1320px)/2)) !important;
      }
    }
  `;
  document.head.appendChild(style);
})();
